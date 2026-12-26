import "server-only";
import { randomUUID } from "node:crypto";
import { after } from "next/server";
import { FILE_MAX, IMAGE_TYPES, cleanMime, cleanName, disposition, fileSize, isAudio, isBlocked, isImage } from "@/domain/files";
import { PLANS } from "@/domain/plans";
import type { FileDto, SharedFileDto } from "@/lib/types";
import { access } from "./chat";
import { withTenant, type Tx } from "./db";
import { translator } from "./i18n";
import { ApiError, forbidden, notFound } from "./http";
import type { AppSession } from "./session";
import { downloadUrl, objectKey, removeObject, storageConfig, storedSize, uploadUrl } from "./storage";

export const fileDto = (f: { id: string; name: string; size: number; mime: string }): FileDto => ({ id: f.id, name: f.name, size: f.size, image: isImage(f.mime), audio: isAudio(f.mime) });
/** Fichiers joints et enregistrements de réunion. */
export const storageUsed = async (tx: Tx) => { const [f, r] = await Promise.all([tx.file.aggregate({ where: { state: { not: "TRASH" } }, _sum: { size: true } }), tx.recording.aggregate({ _sum: { audioSize: true, videoSize: true } })]); return (f._sum.size ?? 0) + Number(r._sum.audioSize ?? 0) + Number(r._sum.videoSize ?? 0); };

/** Réserve la place, puis donne un lien d'envoi valable cinq minutes pour ce seul fichier. */
export async function startUpload(s: AppSession, conversationId: string, p: { name: string; size: number; mime: string }) {
  if (!storageConfig()) throw new ApiError(503, "unconfigured", "L'envoi de fichiers n'est pas encore configuré.");
  const name = cleanName(p.name);
  if (isBlocked(name)) throw new ApiError(422, "file_type", "Ce type de fichier n'est pas accepté : il peut contenir un programme.");
  if (p.size > FILE_MAX) throw new ApiError(422, "file_size", `Ce fichier dépasse ${fileSize(FILE_MAX)}.`);
  const file = await withTenant(s.tenantId, async (tx) => {
    const { member } = await access(tx, s, conversationId);
    if (!member) throw forbidden("Rejoignez le canal pour y envoyer un fichier.");
    // Deux envois simultanés ne peuvent pas dépasser le quota ensemble.
    await tx.$queryRaw`SELECT id FROM organizations WHERE id = ${s.tenantId}::uuid FOR UPDATE`;
    const limit = PLANS[s.plan].storage;
    if (limit !== null && (await storageUsed(tx)) + p.size > limit) throw new ApiError(409, "quota", "L'espace de stockage de votre organisation est plein. Supprimez d'anciens fichiers ou changez d'offre.");
    return tx.file.create({ data: { id: randomUUID(), tenantId: s.tenantId, conversationId, uploaderId: s.membershipId, name, size: p.size, mime: cleanMime(p.mime) } });
  });
  sweepLater(s.tenantId);
  return { file: fileDto(file), url: await uploadUrl(objectKey(s.tenantId, file.id), file.size) };
}

export async function finishUpload(s: AppSession, id: string): Promise<FileDto> {
  const mine = { id, uploaderId: s.membershipId, messageId: null, state: { not: "TRASH" as const } };
  const f = await withTenant(s.tenantId, (tx) => tx.file.findFirst({ where: mine }));
  if (!f) throw notFound("Fichier");
  if ((await storedSize(objectKey(s.tenantId, id))) !== f.size) throw new ApiError(409, "incomplete", "L'envoi du fichier n'est pas terminé. Réessayez.");
  await withTenant(s.tenantId, (tx) => tx.file.updateMany({ where: mine, data: { state: "READY" } }));
  return fileDto(f);
}

/** Un fichier suit les droits de sa conversation ; pas encore envoyé, il n'est visible que de son auteur. */
export async function fileUrl(s: AppSession, id: string, preview: boolean) {
  const f = await withTenant(s.tenantId, async (tx) => {
    const f = await tx.file.findFirst({ where: { id, state: "READY" }, include: { message: { select: { deletedAt: true } } } });
    if (!f || (f.message ? f.message.deletedAt : !f.dailyRunId && f.uploaderId !== s.membershipId)) throw notFound("Fichier");
    const { member } = await access(tx, s, f.conversationId).catch(() => { throw notFound("Fichier"); });
    // Un Daily n'est lisible que des membres du canal, même public.
    if (f.dailyRunId && !member) throw notFound("Fichier");
    return f;
  });
  const inline = preview && (isImage(f.mime) || isAudio(f.mime));
  return { inline, url: await downloadUrl(objectKey(s.tenantId, id), { type: inline ? f.mime : "application/octet-stream", disposition: inline ? "inline" : disposition(f.name), seconds: inline ? 300 : 60 }) };
}

export async function discardUpload(s: AppSession, id: string) {
  await withTenant(s.tenantId, (tx) => tx.file.updateMany({ where: { id, uploaderId: s.membershipId, messageId: null, dailyRunId: null }, data: { state: "TRASH" } }));
  sweepLater(s.tenantId);
}

/** Rattache des fichiers à un message, dans sa transaction : tous, ou l'envoi échoue. */
export async function attachFiles(tx: Tx, s: AppSession, conversationId: string, messageId: string, ids: string[]) {
  for (const [position, id] of ids.entries()) {
    const { count } = await tx.file.updateMany({ where: { id, conversationId, uploaderId: s.membershipId, messageId: null, dailyRunId: null, state: "READY" }, data: { messageId, position } });
    if (!count) throw new ApiError(409, "file_gone", "Un fichier joint n'est plus disponible. Ajoutez-le de nouveau.");
  }
}

/** Enregistre les réponses vocales d'une personne : une par question. Celles qui ont été remplacées sont effacées. */
export async function attachVoices(tx: Tx, s: AppSession, conversationId: string, dailyRunId: string, ids: (string | null)[]) {
  const mine = { dailyRunId, uploaderId: s.membershipId };
  if ((await tx.file.updateMany({ where: { ...mine, id: { notIn: ids.filter((x) => x !== null) } }, data: { state: "TRASH", dailyRunId: null } })).count) sweepLater(s.tenantId);
  for (const [position, id] of ids.entries()) {
    if (!id || (await tx.file.updateMany({ where: { ...mine, id, position, state: "READY" }, data: { position } })).count) continue;
    const { count } = await tx.file.updateMany({ where: { id, conversationId, uploaderId: s.membershipId, messageId: null, dailyRunId: null, state: "READY", mime: { startsWith: "audio/" } }, data: { dailyRunId, position } });
    if (!count) throw new ApiError(409, "file_gone", "Une réponse vocale n'est plus disponible. Enregistrez-la de nouveau.");
  }
}

/**
 * Efface du stockage les fichiers supprimés et les envois abandonnés depuis deux jours. La ligne ne disparaît
 * qu'après l'objet : un échec est repris au passage suivant.
 */
export async function sweep(tenantId: string) {
  const rows = await withTenant(tenantId, (tx) => tx.file.findMany({ where: { OR: [{ state: "TRASH" }, { messageId: null, dailyRunId: null, createdAt: { lt: new Date(Date.now() - 2 * 86_400_000) } }] }, select: { id: true }, take: 25 }));
  // D'abord hors d'usage, pour qu'aucun message ne s'y rattache entre-temps.
  const ids = rows.map((r) => r.id);
  if (!ids.length) return;
  await withTenant(tenantId, (tx) => tx.file.updateMany({ where: { id: { in: ids }, messageId: null, dailyRunId: null }, data: { state: "TRASH" } }));
  const trash = await withTenant(tenantId, (tx) => tx.file.findMany({ where: { id: { in: ids }, state: "TRASH" }, select: { id: true } }));
  const done = (await Promise.all(trash.map(({ id }) => removeObject(objectKey(tenantId, id)).then(() => id, () => null)))).filter((x) => x !== null);
  if (done.length < trash.length) console.error(JSON.stringify({ at: "files", status: "sweep_failed", count: trash.length - done.length }));
  await withTenant(tenantId, (tx) => tx.file.deleteMany({ where: { id: { in: done }, state: "TRASH" } }));
}
export function sweepLater(tenantId: string) {
  if (storageConfig()) after(async () => { try { await sweep(tenantId); } catch (e) { console.error(JSON.stringify({ at: "files", error: (e as Error).name })); } });
}

/** Fichiers partagés dans les conversations de la personne, du plus récent au plus ancien. */
export async function listFiles(tx: Tx, s: AppSession, p: { q: string; kind?: "images" | "documents"; before?: Date; folderId?: string | null; teamId?: string }): Promise<{ files: SharedFileDto[]; more: boolean }> {
  const PAGE = 40;
  const rows = await tx.file.findMany({
    where: {
      state: "READY", message: { is: { deletedAt: null } }, ...(p.before ? { createdAt: { lt: p.before } } : {}), ...(p.q ? { name: { contains: p.q, mode: "insensitive" } } : {}), ...(p.folderId !== undefined ? { folderId: p.folderId } : {}), ...(p.kind === "images" ? { mime: { in: IMAGE_TYPES } } : p.kind ? { mime: { notIn: IMAGE_TYPES } } : {}),
      conversation: { ...(p.teamId ? { teamId: p.teamId } : {}), OR: [{ members: { some: { membershipId: s.membershipId } } }, { kind: "CHANNEL", visibility: "PUBLIC" }] },
    },
    include: { uploader: { include: { user: { select: { displayName: true } } } }, conversation: { include: { members: { where: { membershipId: { not: s.membershipId } }, take: 1, include: { membership: { include: { user: { select: { displayName: true } } } } } } } } }, orderBy: { createdAt: "desc" }, take: PAGE + 1,
  });
  return { more: rows.length > PAGE, files: rows.slice(0, PAGE).map((f) => ({ ...fileDto(f), folderId: f.folderId, by: f.uploader.user.displayName, at: f.createdAt.toISOString(), conversationId: f.conversationId, where: f.conversation.kind === "DM" ? f.conversation.members[0]?.membership.user.displayName ?? "Discussion" : f.conversation.kind === "GROUP" ? f.conversation.name ?? translator(s.locale).t("Groupe") : `#${f.conversation.name}` })) };
}

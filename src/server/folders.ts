import "server-only";
import { randomUUID } from "node:crypto";
import { can } from "@/domain/roles";
import type { FolderDto } from "@/lib/types";
import { access } from "./chat";
import type { Tx } from "./db";
import { ApiError, forbidden, notFound } from "./http";
import type { AppSession } from "./session";

const MAX = 200, lock = (tx: Tx, s: AppSession) => tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`folders:${s.tenantId}`}))`;
export async function listFolders(tx: Tx, s: AppSession): Promise<FolderDto[]> {
  const rows = await tx.folder.findMany({ orderBy: { name: "asc" } });
  return rows.map((f) => ({ id: f.id, name: f.name, canManage: f.createdBy === s.membershipId || can(s.role, "org.manage") }));
}
async function free(tx: Tx, name: string, except?: string) {
  if (await tx.folder.findFirst({ where: { name: { equals: name.replace(/[\\%_]/g, "\\$&"), mode: "insensitive" }, id: { not: except } } })) throw new ApiError(409, "exists", "Un dossier porte déjà ce nom.");
}
async function managed(tx: Tx, s: AppSession, id: string) {
  const f = await tx.folder.findUnique({ where: { id } });
  if (!f) throw notFound("Dossier");
  if (f.createdBy !== s.membershipId && !can(s.role, "org.manage")) throw forbidden("Seuls la personne qui a créé ce dossier et les administrateurs peuvent le modifier.");
}
export async function createFolder(tx: Tx, s: AppSession, name: string) {
  await lock(tx, s); await free(tx, name);
  if ((await tx.folder.count()) >= MAX) throw new ApiError(409, "limit", `Un espace peut avoir ${MAX} dossiers au plus.`);
  const id = randomUUID();
  await tx.folder.create({ data: { id, tenantId: s.tenantId, name, createdBy: s.membershipId } });
  return { id };
}
export async function renameFolder(tx: Tx, s: AppSession, id: string, name: string) {
  await lock(tx, s); await managed(tx, s, id); await free(tx, name, id);
  await tx.folder.update({ where: { id }, data: { name } });
}
/** Les fichiers ne sont jamais supprimés avec le dossier : ils redeviennent non classés. */
export async function deleteFolder(tx: Tx, s: AppSession, id: string) {
  await lock(tx, s); await managed(tx, s, id);
  await tx.file.updateMany({ where: { folderId: id }, data: { folderId: null } });
  await tx.folder.delete({ where: { id } });
}
/** Classe un fichier déjà partagé. Réservé aux membres de sa conversation. */
export async function fileInto(tx: Tx, s: AppSession, id: string, folderId: string | null) {
  await lock(tx, s);
  const f = await tx.file.findFirst({ where: { id, state: "READY", message: { is: { deletedAt: null } } } });
  if (!f) throw notFound("Fichier");
  const { member } = await access(tx, s, f.conversationId).catch(() => { throw notFound("Fichier"); });
  if (!member) throw forbidden("Rejoignez le canal pour classer ses fichiers.");
  if (folderId && !(await tx.folder.findUnique({ where: { id: folderId } }))) throw notFound("Dossier");
  await tx.file.update({ where: { id }, data: { folderId } });
}

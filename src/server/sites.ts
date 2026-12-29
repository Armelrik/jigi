import "server-only";
import { randomUUID } from "node:crypto";
import type { FieldReportDto, SiteDto } from "@/lib/types";
import type { Prisma } from "@/generated/prisma/client";
import { access, reportDto, canAnnounce } from "./chat";
import type { Tx } from "./db";
import { fileDto } from "./files";
import { ApiError, forbidden, notFound } from "./http";
import { translator } from "./i18n";
import type { AppSession } from "./session";

const MAX = 200, PAGE = 30;
const visible = (s: AppSession): Prisma.ConversationWhereInput => ({ OR: [{ members: { some: { membershipId: s.membershipId } } }, { kind: "CHANNEL", visibility: "PUBLIC" }] });
const where = (s: AppSession, c: { kind: string; name: string | null }) => (c.kind === "CHANNEL" ? `#${c.name}` : c.name ?? translator(s.locale).t("Groupe"));

/** Sites dont la personne peut lire la conversation : un site ne révèle jamais un canal privé. */
export async function listSites(tx: Tx, s: AppSession): Promise<SiteDto[]> {
  const rows = await tx.site.findMany({ where: { conversation: visible(s) }, include: { conversation: { include: { members: { where: { membershipId: s.membershipId }, select: { membershipId: true } } } } }, orderBy: { name: "asc" } });
  return rows.map((r) => ({ id: r.id, name: r.name, conversationId: r.conversationId, where: where(s, r.conversation), joined: !!r.conversation.members.length, archived: !!r.archivedAt, canManage: canAnnounce(s, r.conversation) }));
}
async function free(tx: Tx, s: AppSession, name: string, except?: string) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`sites:${s.tenantId}`}))`;
  // Seuls les sites visibles comptent : le refus ne doit pas révéler celui d'un canal privé.
  if (await tx.site.findFirst({ where: { name: { equals: name.replace(/[\\%_]/g, "\\$&"), mode: "insensitive" }, id: { not: except }, conversation: visible(s) } })) throw new ApiError(409, "exists", "Un site porte déjà ce nom.");
}
export async function createSite(tx: Tx, s: AppSession, p: { name: string; conversationId: string }) {
  const { conv, member } = await access(tx, s, p.conversationId);
  if (!member || !canAnnounce(s, conv)) throw forbidden("Seuls les responsables membres de ce canal peuvent y ajouter un site.");
  await free(tx, s, p.name);
  if ((await tx.site.count()) >= MAX) throw new ApiError(409, "limit", "Un espace peut avoir 200 sites au plus.");
  const id = randomUUID();
  await tx.site.create({ data: { id, tenantId: s.tenantId, conversationId: conv.id, name: p.name, createdBy: s.membershipId } });
  return { id };
}
/** Site d'une conversation accessible. Sinon 404, sans révéler son existence. */
async function siteOf(tx: Tx, s: AppSession, id: string) {
  const site = await tx.site.findUnique({ where: { id } });
  if (!site) throw notFound("Site");
  const { conv, member } = await access(tx, s, site.conversationId).catch(() => { throw notFound("Site"); });
  return { site, conv, member };
}
export async function updateSite(tx: Tx, s: AppSession, id: string, p: { name?: string; archived?: boolean }) {
  const { conv } = await siteOf(tx, s, id);
  if (!canAnnounce(s, conv)) throw forbidden("Seuls les responsables peuvent modifier un site.");
  if (p.name) await free(tx, s, p.name, id);
  await tx.site.update({ where: { id }, data: { name: p.name, ...(p.archived === undefined ? {} : { archivedAt: p.archived ? new Date() : null }) } });
}
export async function openSite(tx: Tx, s: AppSession, id: string) {
  const { site, member } = await siteOf(tx, s, id);
  if (!member) throw forbidden("Rejoignez le canal d'abord.");
  return site;
}

const include = { site: { include: { conversation: { select: { kind: true, name: true } } } }, message: { include: { sender: { select: { user: { select: { displayName: true } } } }, files: { where: { state: "READY" }, orderBy: { position: "asc" } } } } } satisfies Prisma.FieldReportInclude;
/** Rapports lisibles par la personne, du plus récent au plus ancien, selon l'heure de prise. */
export async function listReports(tx: Tx, s: AppSession, p: { siteId?: string; from?: Date; to?: Date; problem?: boolean; after?: string }): Promise<{ reports: FieldReportDto[]; more: boolean }> {
  const cursor = p.after && (await tx.fieldReport.findUnique({ where: { messageId: p.after }, select: { messageId: true } }));
  const rows = await tx.fieldReport.findMany({
    where: { siteId: p.siteId, ...(p.problem ? { problem: true } : {}), takenAt: { gte: p.from, lt: p.to }, message: { is: { deletedAt: null } }, site: { conversation: visible(s) } },
    include, orderBy: [{ takenAt: "desc" }, { messageId: "desc" }], take: PAGE + 1, ...(cursor ? { cursor, skip: 1 } : {}),
  });
  return { more: rows.length > PAGE, reports: rows.slice(0, PAGE).map((r) => ({ id: r.messageId, conversationId: r.site.conversationId, where: where(s, r.site.conversation), senderId: r.message.senderId, sender: r.message.sender.user.displayName, body: r.message.body, sentAt: r.message.createdAt.toISOString(), files: r.message.files.map(fileDto), report: reportDto(r) })) };
}

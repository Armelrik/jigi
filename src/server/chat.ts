import "server-only";
import { randomUUID } from "node:crypto";
import { groupTitle, mentionedIds, plainText } from "@/domain/text";
import type { Position } from "@/domain/report";
import type { AnnounceDto, ConversationDto, MessageDto, MessagePage, PendingAnnouncementDto, PollDto, ReportInfoDto } from "@/lib/types";
import type { Conversation, Prisma } from "@/generated/prisma/client";
import type { Tx } from "./db";
import { attachFiles, fileDto, sweepLater } from "./files";
import { ApiError, forbidden, notFound } from "./http";
import { translator } from "./i18n";
import { cancelMissedMessage, scheduleMissed } from "./missed";
import { pushMessage } from "./push";
import { memberChannel, publish } from "./realtime";
import type { AppSession } from "./session";

const PAGE = 50;

/** Conversation accessible : membre, ou canal public. Sinon 404, sans révéler son existence. */
export async function access(tx: Tx, s: AppSession, id: string) {
  const c = await tx.conversation.findUnique({ where: { id }, include: { members: { where: { membershipId: s.membershipId } } } });
  if (!c || (!c.members[0] && !(c.kind === "CHANNEL" && c.visibility === "PUBLIC"))) throw notFound("Conversation");
  return { conv: c as Conversation, member: c.members[0] ?? null };
}
/** Groupe : la personne qui l'a créé et les administrateurs qui en sont membres peuvent en retirer quelqu'un, sans modérer ses messages. */
export const canRemoveMembers = (s: AppSession, c: Conversation) => canManageConversation(s, c) || (c.kind === "GROUP" && (c.createdBy === s.membershipId || s.role === "OWNER" || s.role === "ADMIN"));
export const canManageConversation = (s: AppSession, c: Conversation) => c.kind === "CHANNEL" && (c.createdBy === s.membershipId || s.role === "OWNER" || s.role === "ADMIN");

/** Annonce à confirmer : les responsables, et la personne qui a créé le canal. */
export const canAnnounce = (s: AppSession, c: Conversation) => c.kind !== "DM" && (s.role !== "MEMBER" || canManageConversation(s, c));

export async function listConversations(tx: Tx, s: AppSession): Promise<ConversationDto[]> {
  const rows = await tx.conversation.findMany({
    where: { OR: [{ members: { some: { membershipId: s.membershipId } } }, { kind: "CHANNEL", visibility: "PUBLIC" }] },
    include: { members: { include: { membership: { select: { user: { select: { displayName: true } } } } } } }, orderBy: { updatedAt: "desc" },
  });
  const mentions = await tx.$queryRaw<{ id: string; n: number }[]>`
    SELECT m.conversation_id AS id, count(*)::int AS n FROM mentions x JOIN messages m ON m.id = x.message_id
      JOIN conversation_members cm ON cm.conversation_id = m.conversation_id AND cm.membership_id = x.membership_id
     WHERE x.membership_id = ${s.membershipId}::uuid AND m.seq > cm.last_read_seq AND m.deleted_at IS NULL GROUP BY 1`;
  const count = new Map(mentions.map((m) => [m.id, m.n]));
  const { t } = translator(s.locale);
  return rows.map((c) => {
    const me = c.members.find((m) => m.membershipId === s.membershipId);
    const other = c.members.find((m) => m.membershipId !== s.membershipId) ?? me;
    return {
      id: c.id, kind: c.kind, name: c.kind === "DM" ? other?.membership.user.displayName ?? "Discussion" : c.kind === "GROUP" ? groupTitle(c.name, c.members.filter((m) => m !== me).map((m) => m.membership.user.displayName).sort((a, b) => a.localeCompare(b, "fr")), t("Groupe")) : c.name!, customName: c.kind === "GROUP" ? c.name : null, topic: c.topic, visibility: c.visibility, joined: !!me,
      unread: me ? Math.max(0, c.lastSeq - me.lastReadSeq) : 0, mentions: count.get(c.id) ?? 0, memberIds: c.members.map((m) => m.membershipId), updatedAt: c.updatedAt.toISOString(), canManage: canRemoveMembers(s, c), canAnnounce: canAnnounce(s, c), teamId: c.teamId,
    };
  });
}

const include = {
  sender: { select: { user: { select: { displayName: true } } } }, reactions: true, receipts: { select: { membershipId: true } }, report: { include: { site: { select: { name: true } } } }, files: { orderBy: { position: "asc" } }, poll: { include: { options: { include: { votes: { select: { membershipId: true } } }, orderBy: { position: "asc" } } } },
  replyTo: { include: { files: { take: 1, orderBy: { position: "asc" } }, sender: { select: { user: { select: { displayName: true } } } } } },
} satisfies Prisma.MessageInclude;
type Row = Prisma.MessageGetPayload<{ include: typeof include }>;

function pollDto(p: NonNullable<Row["poll"]>, me: string): PollDto {
  const mine = p.options.filter((o) => o.votes.some((v) => v.membershipId === me)).map((o) => o.id);
  return { multiple: p.multiple, anonymous: p.anonymous, closed: !!p.closedAt, mine, voters: new Set(p.options.flatMap((o) => o.votes.map((v) => v.membershipId))).size, options: p.options.map((o) => ({ id: o.id, label: o.label, votes: o.votes.length, by: p.anonymous ? null : o.votes.map((v) => v.membershipId) })) };
}
export const reportDto = (r: Prisma.FieldReportGetPayload<{ include: { site: { select: { name: true } } } }>): ReportInfoDto => ({ siteId: r.siteId, site: r.site.name, problem: r.problem, at: r.takenAt.toISOString(), position: r.latitude === null || r.longitude === null ? null : { latitude: r.latitude, longitude: r.longitude, accuracy: r.accuracy } });
function announceDto(s: AppSession, r: Row, members: string[]): AnnounceDto {
  const confirmed = r.receipts.map((x) => x.membershipId), waiting = members.filter((m) => m !== r.senderId && !confirmed.includes(m)), named = r.senderId === s.membershipId || s.role !== "MEMBER";
  return { done: confirmed.length, total: confirmed.length + waiting.length, mine: confirmed.includes(s.membershipId), confirmed: named ? confirmed : null, waiting: named ? waiting : null };
}
async function toDto(tx: Tx, s: AppSession, rows: Row[]): Promise<MessageDto[]> {
  const ids = rows.flatMap((r) => (r.meetingId ? [r.meetingId] : []));
  const calls = new Map(ids.length ? (await tx.meeting.findMany({ where: { id: { in: ids } } })).map((m) => [m.id, m]) : []);
  const told = [...new Set(rows.flatMap((r) => (r.kind === "ANNOUNCE" && !r.deletedAt ? [r.conversationId] : [])))];
  const members = told.length ? await tx.conversationMember.findMany({ where: { conversationId: { in: told }, membership: { status: "ACTIVE" } }, select: { conversationId: true, membershipId: true, joinedAt: true } }) : [];
  return rows.map((r) => {
    const call = r.meetingId ? calls.get(r.meetingId) : undefined;
    const by = new Map<string, string[]>();
    for (const x of r.reactions) by.set(x.emoji, [...(by.get(x.emoji) ?? []), x.membershipId]);
    return {
      id: r.id, clientId: r.clientId, seq: r.seq, rev: r.rev, senderId: r.senderId, senderName: r.sender.user.displayName, kind: r.kind, body: r.deletedAt ? "" : r.body,
      createdAt: r.createdAt.toISOString(), edited: !!r.editedAt, deleted: !!r.deletedAt,
      replyTo: r.replyTo ? { id: r.replyTo.id, name: r.replyTo.sender.user.displayName, excerpt: r.replyTo.deletedAt ? "Message supprimé" : plainText(r.replyTo.body).slice(0, 120) || (r.replyTo.files[0] ? `Fichier : ${r.replyTo.files[0].name}` : "") } : null,
      reactions: r.deletedAt ? [] : [...by].map(([emoji, who]) => ({ emoji, by: who })),
      call: call ? { code: call.code, live: call.state === "LIVE" || call.state === "SCHEDULED", audioOnly: call.audioOnly } : null, files: r.deletedAt ? [] : r.files.map(fileDto),
      pinned: !!r.pinnedAt && !r.deletedAt, poll: r.poll && !r.deletedAt ? pollDto(r.poll, s.membershipId) : null,
      announce: r.kind === "ANNOUNCE" && !r.deletedAt ? announceDto(s, r, members.filter((m) => m.conversationId === r.conversationId && m.joinedAt <= r.createdAt).map((m) => m.membershipId)) : null,
      report: r.report && !r.deletedAt ? reportDto(r.report) : null,
    };
  });
}

/** Dernière page, page plus ancienne (`before` : numéro) ou changements depuis un curseur (`after` : révision). */
export async function readMessages(tx: Tx, s: AppSession, id: string, q: { before?: number; after?: number }): Promise<MessagePage> {
  const { conv } = await access(tx, s, id);
  if (q.after !== undefined) {
    const rows = await tx.message.findMany({ where: { conversationId: id, rev: { gt: q.after } }, include, orderBy: { rev: "asc" }, take: 200 });
    return { messages: await toDto(tx, s, rows), rev: rows.length === 200 ? rows[199]!.rev : conv.rev, hasMore: rows.length === 200 };
  }
  const rows = await tx.message.findMany({ where: { conversationId: id, ...(q.before ? { seq: { lt: q.before } } : {}) }, include, orderBy: { seq: "desc" }, take: PAGE + 1 });
  return { messages: await toDto(tx, s, rows.slice(0, PAGE).reverse()), rev: conv.rev, hasMore: rows.length > PAGE };
}

async function notify(tx: Tx, s: AppSession, id: string, version: number) {
  const members = await tx.conversationMember.findMany({ where: { conversationId: id }, select: { membershipId: true } });
  publish(members.map((m) => memberChannel(s.tenantId, m.membershipId)), { tenantId: s.tenantId, type: "message.changed", entityId: id, version });
}

export async function sendMessage(tx: Tx, s: AppSession, id: string, p: { clientId: string; body: string; replyToId?: string; meetingId?: string; fileIds?: string[]; announce?: boolean; report?: { siteId: string; problem: boolean; takenAt: Date; position: Position | null }; poll?: { options: string[]; multiple: boolean; anonymous: boolean } }): Promise<MessageDto> {
  const { conv, member } = await access(tx, s, id);
  if (p.announce && !canAnnounce(s, conv)) throw forbidden("Seuls les responsables peuvent publier une annonce ici.");
  // Verrou de la conversation : numérotation continue et renvoi simultané sans doublon.
  await tx.$queryRaw`SELECT id FROM conversations WHERE id = ${id}::uuid FOR UPDATE`;
  const again = await tx.message.findUnique({ where: { conversationId_clientId: { conversationId: id, clientId: p.clientId } }, include });
  if (again) {
    if (again.senderId !== s.membershipId) throw new ApiError(409, "conflict", "Identifiant de message déjà utilisé.");
    return (await toDto(tx, s, [again]))[0]!;
  }
  if (p.replyToId && !(await tx.message.findFirst({ where: { id: p.replyToId, conversationId: id } }))) throw notFound("Message d'origine");
  const c = await tx.conversation.update({ where: { id }, data: { lastSeq: { increment: 1 }, rev: { increment: 1 }, updatedAt: new Date() } });
  const row = await tx.message.create({ data: { tenantId: s.tenantId, conversationId: id, senderId: s.membershipId, kind: p.meetingId ? "CALL" : p.poll ? "POLL" : p.announce ? "ANNOUNCE" : p.report ? "REPORT" : "TEXT", body: p.body, clientId: p.clientId, seq: c.lastSeq, rev: c.rev, replyToId: p.replyToId, meetingId: p.meetingId } });
  if (member) await tx.conversationMember.update({ where: { conversationId_membershipId: { conversationId: id, membershipId: s.membershipId } }, data: { lastReadSeq: c.lastSeq } });
  else await tx.conversationMember.create({ data: { tenantId: s.tenantId, conversationId: id, membershipId: s.membershipId, lastReadSeq: c.lastSeq } });
  if (p.fileIds?.length) await attachFiles(tx, s, id, row.id, p.fileIds);
  if (p.report) await tx.fieldReport.create({ data: { messageId: row.id, tenantId: s.tenantId, siteId: p.report.siteId, problem: p.report.problem, takenAt: p.report.takenAt, ...p.report.position } });
  if (p.poll) {
    await tx.poll.create({ data: { messageId: row.id, tenantId: s.tenantId, multiple: p.poll.multiple, anonymous: p.poll.anonymous } });
    await tx.pollOption.createMany({ data: p.poll.options.map((label, position) => ({ tenantId: s.tenantId, messageId: row.id, position, label })) });
  }
  await saveMentions(tx, s, id, row.id, p.body);
  await notify(tx, s, id, c.rev);
  pushMessage(s.tenantId, row.id); scheduleMissed(s.tenantId, row.id);
  return (await toDto(tx, s, [await tx.message.findUniqueOrThrow({ where: { id: row.id }, include })]))[0]!;
}

/** Une mention n'avertit que les membres de la conversation : elle ne révèle jamais un canal privé. */
async function saveMentions(tx: Tx, s: AppSession, conversationId: string, messageId: string, body: string) {
  const ids = mentionedIds(body).filter((i) => i !== s.membershipId);
  if (!ids.length) return;
  const members = await tx.conversationMember.findMany({ where: { conversationId, membershipId: { in: ids } }, select: { membershipId: true } });
  await tx.mention.createMany({ data: members.map((m) => ({ tenantId: s.tenantId, messageId, membershipId: m.membershipId })), skipDuplicates: true });
}

async function touch(tx: Tx, s: AppSession, conversationId: string, messageId: string, data: Prisma.MessageUpdateInput = {}) {
  const c = await tx.conversation.update({ where: { id: conversationId }, data: { rev: { increment: 1 } } });
  await tx.message.update({ where: { id: messageId }, data: { ...data, rev: c.rev } });
  await notify(tx, s, conversationId, c.rev);
}
async function visibleMessage(tx: Tx, s: AppSession, id: string) {
  const m = await tx.message.findUnique({ where: { id } });
  if (!m || m.deletedAt) throw notFound("Message");
  const { conv } = await access(tx, s, m.conversationId).catch(() => { throw notFound("Message"); });
  return { m, conv };
}
export async function editMessage(tx: Tx, s: AppSession, id: string, body: string) {
  const { m } = await visibleMessage(tx, s, id);
  if (m.senderId !== s.membershipId || m.kind !== "TEXT") throw forbidden("Vous ne pouvez modifier que vos messages.");
  await touch(tx, s, m.conversationId, id, { body, editedAt: new Date() });
  await saveMentions(tx, s, m.conversationId, id, body);
}
export async function deleteMessage(tx: Tx, s: AppSession, id: string) {
  const { m, conv } = await visibleMessage(tx, s, id);
  if (m.senderId !== s.membershipId && !canManageConversation(s, conv)) throw forbidden("Vous ne pouvez supprimer que vos messages.");
  await touch(tx, s, m.conversationId, id, { body: "", deletedAt: new Date(), pinnedAt: null, pinnedBy: null });
  if (m.kind === "POLL") await tx.poll.deleteMany({ where: { messageId: id } });
  if (m.kind === "REPORT") await tx.fieldReport.deleteMany({ where: { messageId: id } });
  cancelMissedMessage(s.tenantId, m.conversationId, m.seq);
  if ((await tx.file.updateMany({ where: { messageId: id }, data: { state: "TRASH" } })).count) sweepLater(s.tenantId);
  return m.senderId !== s.membershipId;
}
export async function react(tx: Tx, s: AppSession, id: string, emoji: string) {
  const { m } = await visibleMessage(tx, s, id);
  const key = { messageId: id, membershipId: s.membershipId, emoji };
  const { count } = await tx.reaction.deleteMany({ where: key });
  if (!count) await tx.reaction.create({ data: { ...key, tenantId: s.tenantId } });
  await touch(tx, s, m.conversationId, id);
}
// ── Épingles ────────────────────────────────────────────────────────

const PINS = 50;
/** Message d'une conversation dont la personne est membre : lire un canal public ne suffit pas pour y agir. */
async function joinedMessage(tx: Tx, s: AppSession, id: string) {
  const { m, conv } = await visibleMessage(tx, s, id);
  if (!(await access(tx, s, conv.id)).member) throw forbidden("Rejoignez le canal d'abord.");
  // Même verrou que l'envoi : épingles et votes simultanés passent l'un après l'autre.
  await tx.$queryRaw`SELECT id FROM conversations WHERE id = ${conv.id}::uuid FOR UPDATE`;
  return { m, conv };
}
export async function pinMessage(tx: Tx, s: AppSession, id: string, pinned: boolean) {
  const { m } = await joinedMessage(tx, s, id);
  if (!!m.pinnedAt === pinned) return;
  if (pinned && (await tx.message.count({ where: { conversationId: m.conversationId, pinnedAt: { not: null } } })) >= PINS) throw new ApiError(409, "pins", "Cette conversation a déjà 50 messages épinglés. Détachez-en un d'abord.");
  await touch(tx, s, m.conversationId, id, pinned ? { pinnedAt: new Date(), pinnedBy: s.membershipId } : { pinnedAt: null, pinnedBy: null });
}
export async function listPins(tx: Tx, s: AppSession, id: string): Promise<MessageDto[]> {
  await access(tx, s, id);
  return toDto(tx, s, await tx.message.findMany({ where: { conversationId: id, pinnedAt: { not: null }, deletedAt: null }, include, orderBy: { pinnedAt: "desc" }, take: PINS }));
}

// ── Sondages ────────────────────────────────────────────────────────

async function openPoll(tx: Tx, s: AppSession, id: string) {
  const { m, conv } = await joinedMessage(tx, s, id), poll = m.kind === "POLL" ? await tx.poll.findUnique({ where: { messageId: id }, include: { options: true } }) : null;
  if (!poll) throw notFound("Sondage");
  if (poll.closedAt) throw new ApiError(409, "closed", "Ce sondage est terminé.");
  return { m, conv, poll };
}
/** Remplace les choix de la personne ; une liste vide retire son vote. */
export async function vote(tx: Tx, s: AppSession, id: string, optionIds: string[]) {
  const { m, poll } = await openPoll(tx, s, id), chosen = [...new Set(optionIds)];
  if (chosen.some((o) => !poll.options.some((x) => x.id === o))) throw notFound("Réponse");
  if (chosen.length > 1 && !poll.multiple) throw new ApiError(422, "single", "Une seule réponse est possible.");
  await tx.pollVote.deleteMany({ where: { membershipId: s.membershipId, optionId: { in: poll.options.map((o) => o.id) } } });
  await tx.pollVote.createMany({ data: chosen.map((optionId) => ({ optionId, membershipId: s.membershipId, tenantId: s.tenantId })) });
  await touch(tx, s, m.conversationId, id);
}
export async function closePoll(tx: Tx, s: AppSession, id: string) {
  const { m, conv } = await openPoll(tx, s, id);
  if (m.senderId !== s.membershipId && !canManageConversation(s, conv)) throw forbidden("Seul l'auteur du sondage peut le terminer.");
  await tx.poll.update({ where: { messageId: id }, data: { closedAt: new Date() } });
  await touch(tx, s, m.conversationId, id);
}

// ── Annonces ────────────────────────────────────────────────────────

export async function confirmAnnouncement(tx: Tx, s: AppSession, id: string) {
  const { m } = await joinedMessage(tx, s, id);
  if (m.kind !== "ANNOUNCE") throw notFound("Annonce");
  if (m.senderId === s.membershipId) throw forbidden("Vous êtes l'auteur de cette annonce.");
  const { count } = await tx.announcementReceipt.createMany({ data: [{ messageId: id, membershipId: s.membershipId, tenantId: s.tenantId }], skipDuplicates: true });
  if (count) await touch(tx, s, m.conversationId, id);
}
/** Annonces des 30 derniers jours que la personne n'a pas confirmées, parues depuis son arrivée dans la conversation. */
export async function pendingAnnouncements(tx: Tx, s: AppSession): Promise<PendingAnnouncementDto[]> {
  const rows = await tx.$queryRaw<{ id: string; conversation_id: string; body: string; created_at: Date; sender: string; kind: string; name: string | null; voice: boolean }[]>`
    SELECT m.id, m.conversation_id, m.body, m.created_at, u.display_name AS sender, c.kind::text AS kind, c.name, EXISTS (SELECT 1 FROM files f WHERE f.message_id = m.id AND f.mime LIKE 'audio/%') AS voice
      FROM conversation_members cm JOIN messages m ON m.conversation_id = cm.conversation_id AND m.kind = 'ANNOUNCE' AND m.deleted_at IS NULL AND m.sender_id <> cm.membership_id AND m.created_at >= cm.joined_at AND m.created_at > now() - interval '30 days'
      JOIN conversations c ON c.id = m.conversation_id JOIN memberships ms ON ms.id = m.sender_id JOIN users u ON u.id = ms.user_id
     WHERE cm.membership_id = ${s.membershipId}::uuid AND NOT EXISTS (SELECT 1 FROM announcement_receipts r WHERE r.message_id = m.id AND r.membership_id = cm.membership_id)
     ORDER BY m.created_at DESC LIMIT 10`;
  const { t } = translator(s.locale);
  return rows.map((r) => ({ id: r.id, conversationId: r.conversation_id, where: r.kind === "CHANNEL" ? `#${r.name}` : r.name ?? t("Groupe"), sender: r.sender, excerpt: plainText(r.body).slice(0, 160), voice: r.voice, at: r.created_at.toISOString() }));
}

/** Rafraîchit la carte d'appel affichée dans la conversation. */
export async function refreshCall(tx: Tx, tenantId: string, meetingId: string) {
  const m = await tx.message.findFirst({ where: { meetingId } });
  if (m) await touch(tx, { tenantId } as AppSession, m.conversationId, m.id);
}

export async function openDm(tx: Tx, s: AppSession, otherId: string): Promise<string> {
  if (!(await tx.membership.findFirst({ where: { id: otherId, status: "ACTIVE" } }))) throw notFound("Membre");
  const ids = [...new Set([s.membershipId, otherId])].sort();
  const dmKey = ids.join(":");
  await tx.conversation.createMany({ data: [{ id: randomUUID(), tenantId: s.tenantId, kind: "DM", visibility: "PRIVATE", dmKey, createdBy: s.membershipId }], skipDuplicates: true });
  const c = await tx.conversation.findUniqueOrThrow({ where: { tenantId_dmKey: { tenantId: s.tenantId, dmKey } } });
  await tx.conversationMember.createMany({ data: ids.map((membershipId) => ({ tenantId: s.tenantId, conversationId: c.id, membershipId })), skipDuplicates: true });
  return c.id;
}

/** Recherche limitée aux conversations accessibles. */
export async function search(tx: Tx, s: AppSession, q: string) {
  const rows = await tx.$queryRaw<{ id: string; conversation_id: string; body: string; created_at: Date; sender: string; kind: string; name: string | null }[]>`
    SELECT m.id, m.conversation_id, m.body, m.created_at, u.display_name AS sender, c.kind::text AS kind, c.name
      FROM messages m JOIN conversations c ON c.id = m.conversation_id JOIN memberships ms ON ms.id = m.sender_id JOIN users u ON u.id = ms.user_id
     WHERE m.deleted_at IS NULL AND m.kind IN ('TEXT', 'POLL', 'ANNOUNCE', 'REPORT')
       AND (to_tsvector('simple', m.body) @@ plainto_tsquery('simple', ${q}) OR m.body ILIKE ${`%${q.replace(/[\\%_]/g, "\\$&")}%`})
       AND ((c.kind = 'CHANNEL' AND c.visibility = 'PUBLIC') OR EXISTS (SELECT 1 FROM conversation_members cm WHERE cm.conversation_id = c.id AND cm.membership_id = ${s.membershipId}::uuid))
     ORDER BY m.created_at DESC LIMIT 20`;
  const { t } = translator(s.locale);
  return rows.map((r) => ({ id: r.id, conversationId: r.conversation_id, excerpt: plainText(r.body).slice(0, 160), createdAt: r.created_at.toISOString(), sender: r.sender, where: r.kind === "DM" ? t("Discussion privée") : r.kind === "GROUP" ? r.name ?? t("Groupe") : `#${r.name}` }));
}

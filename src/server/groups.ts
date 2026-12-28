import "server-only";
import { randomUUID } from "node:crypto";
import { audit } from "./audit";
import { access } from "./chat";
import type { Tx } from "./db";
import { ApiError, notFound } from "./http";
import { memberChannel, publish } from "./realtime";
import type { AppSession } from "./session";

export const GROUP_MAX = 50;
const tell = (s: AppSession, ids: string[], entityId: string) => publish(ids.map((id) => memberChannel(s.tenantId, id)), { tenantId: s.tenantId, type: "conversation.changed", entityId });
export const groupFull = () => new ApiError(409, "limit", "Un groupe réunit 50 personnes au plus. Au-delà, créez un canal.");

/** Sans nom, les mêmes personnes retrouvent leur groupe au lieu d'en ouvrir un second. */
export async function createGroup(tx: Tx, s: AppSession, p: { name?: string; memberIds: string[] }) {
  const others = (await tx.membership.findMany({ where: { id: { in: p.memberIds, not: s.membershipId }, status: "ACTIVE" }, select: { id: true } })).map((m) => m.id);
  if (others.length < 2) throw new ApiError(422, "members", "Choisissez au moins deux collègues.");
  if (others.length >= GROUP_MAX) throw groupFull();
  const ids = [s.membershipId, ...others].sort(), name = p.name || null;
  if (!name) {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`groups:${s.tenantId}`}))`;
    const same = await tx.$queryRaw<{ id: string }[]>`
      SELECT c.id FROM conversations c JOIN conversation_members m ON m.conversation_id = c.id WHERE c.kind = 'GROUP' AND c.name IS NULL
       GROUP BY c.id HAVING array_agg(m.membership_id ORDER BY m.membership_id) = ${ids}::uuid[] LIMIT 1`;
    if (same[0]) return { id: same[0].id };
  }
  const id = randomUUID();
  await tx.conversation.create({ data: { id, tenantId: s.tenantId, kind: "GROUP", name, visibility: "PRIVATE", createdBy: s.membershipId } });
  await tx.conversationMember.createMany({ data: ids.map((membershipId) => ({ tenantId: s.tenantId, conversationId: id, membershipId })) });
  await audit(tx, { tenantId: s.tenantId, actorId: s.userId, action: "group.create", target: id });
  tell(s, others, id);
  return { id };
}
/** Tout membre peut renommer ; un nom vide rend au groupe la liste de ses membres. */
export async function renameGroup(tx: Tx, s: AppSession, id: string, name: string) {
  const { conv } = await access(tx, s, id);
  if (conv.kind !== "GROUP") throw notFound("Groupe");
  await tx.conversation.update({ where: { id }, data: { name: name || null } });
  tell(s, (await tx.conversationMember.findMany({ where: { conversationId: id }, select: { membershipId: true } })).map((m) => m.membershipId), id);
}
/** Le plus ancien membre prend la suite quand la personne qui a créé le groupe n'y est plus. */
export async function handOver(tx: Tx, gone: string[]) {
  await tx.$executeRaw`
    UPDATE conversations c SET created_by = (SELECT m.membership_id FROM conversation_members m WHERE m.conversation_id = c.id ORDER BY m.joined_at, m.membership_id LIMIT 1)
     WHERE c.kind = 'GROUP' AND c.created_by = ANY(${gone}::uuid[]) AND EXISTS (SELECT 1 FROM conversation_members m WHERE m.conversation_id = c.id)
       AND NOT EXISTS (SELECT 1 FROM conversation_members m WHERE m.conversation_id = c.id AND m.membership_id = c.created_by)`;
}
/** Accès coupé : la personne sort des équipes, canaux et groupes. Ses discussions privées restent à ses collègues. */
export async function leaveEverything(tx: Tx, ids: string[]) {
  await tx.picture.deleteMany({ where: { membershipId: { in: ids } } });
  await tx.teamMember.deleteMany({ where: { membershipId: { in: ids } } });
  await tx.scheduledMessage.deleteMany({ where: { senderId: { in: ids } } });
  await tx.conversationMember.deleteMany({ where: { membershipId: { in: ids }, conversation: { kind: { not: "DM" } } } });
  await handOver(tx, ids);
}

import "server-only";
import { randomUUID } from "node:crypto";
import { can } from "@/domain/roles";
import { channelSlug } from "@/domain/text";
import type { TeamDto } from "@/lib/types";
import { audit } from "./audit";
import type { Tx } from "./db";
import { ApiError, forbidden, notFound } from "./http";
import { memberChannel, publish } from "./realtime";
import type { AppSession } from "./session";

/** Le nom et la composition des équipes sont visibles de tout l'espace, comme l'annuaire. Leur contenu, seulement de leurs membres. */
export async function listTeams(tx: Tx, s: AppSession): Promise<TeamDto[]> {
  const rows = await tx.team.findMany({ include: { members: { where: { membership: { status: "ACTIVE" } }, include: { membership: { select: { user: { select: { displayName: true } } } } } } }, orderBy: { name: "asc" } });
  return rows.map((t) => {
    const me = t.members.find((m) => m.membershipId === s.membershipId);
    return { id: t.id, name: t.name, description: t.description, mine: !!me, canManage: !!me?.lead || can(s.role, "org.manage"), members: t.members.map((m) => ({ id: m.membershipId, name: m.membership.user.displayName, lead: m.lead })).sort((a, b) => Number(b.lead) - Number(a.lead) || a.name.localeCompare(b.name, "fr")) };
  });
}
/** Verrouille l'équipe : une arrivée et la création d'un canal ne peuvent pas se croiser. */
async function lockTeam(tx: Tx, s: AppSession, id: string, need: "member" | "manage") {
  await tx.$queryRaw`SELECT id FROM teams WHERE id = ${id}::uuid FOR UPDATE`;
  const team = await tx.team.findUnique({ where: { id }, include: { members: true } });
  if (!team) throw notFound("Équipe");
  const me = team.members.find((m) => m.membershipId === s.membershipId);
  if (need === "manage" ? !me?.lead && !can(s.role, "org.manage") : !me) throw forbidden(need === "manage" ? "Réservé aux responsables de l'équipe." : "Réservé aux membres de l'équipe.");
  return team;
}
async function freeName(tx: Tx, s: AppSession, name: string, except?: string) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`teams:${s.tenantId}`}))`;
  if (await tx.team.findFirst({ where: { name: { equals: name.replace(/[\\%_]/g, "\\$&"), mode: "insensitive" }, id: { not: except } } })) throw new ApiError(409, "exists", "Une équipe porte déjà ce nom.");
}
const active = async (tx: Tx, ids: string[]) => (await tx.membership.findMany({ where: { id: { in: ids }, status: "ACTIVE" }, select: { id: true } })).map((m) => m.id);
const tell = (s: AppSession, ids: string[], entityId: string) => publish(ids.map((id) => memberChannel(s.tenantId, id)), { tenantId: s.tenantId, type: "conversation.changed", entityId });

/** Canal privé ouvert à toute l'équipe. */
export async function addChannel(tx: Tx, s: AppSession, name: string, topic: string | null, memberIds: string[], teamId: string) {
  const id = randomUUID();
  await tx.conversation.create({ data: { id, tenantId: s.tenantId, kind: "CHANNEL", name, topic, visibility: "PRIVATE", createdBy: s.membershipId, teamId } });
  await tx.conversationMember.createMany({ data: memberIds.map((membershipId) => ({ tenantId: s.tenantId, conversationId: id, membershipId })) });
  await audit(tx, { tenantId: s.tenantId, actorId: s.userId, action: "channel.create", target: id, detail: { visibility: "PRIVATE", team: teamId } });
  tell(s, memberIds, id);
  return id;
}
export const teamMembers = async (tx: Tx, s: AppSession, id: string) => active(tx, (await lockTeam(tx, s, id, "member")).members.map((m) => m.membershipId));

export async function createTeam(tx: Tx, s: AppSession, p: { name: string; description?: string; memberIds: string[] }) {
  if (!can(s.role, "teams.create")) throw forbidden("Seuls les responsables et les administrateurs peuvent créer une équipe.");
  await freeName(tx, s, p.name);
  if ((await tx.team.count()) >= 200) throw new ApiError(409, "limit", "Un espace peut avoir 200 équipes au plus.");
  const id = randomUUID(), members = [...new Set([s.membershipId, ...(await active(tx, p.memberIds))])];
  await tx.team.create({ data: { id, tenantId: s.tenantId, name: p.name, description: p.description || null, createdBy: s.membershipId } });
  await tx.teamMember.createMany({ data: members.map((membershipId) => ({ tenantId: s.tenantId, teamId: id, membershipId, lead: membershipId === s.membershipId })) });
  await audit(tx, { tenantId: s.tenantId, actorId: s.userId, action: "team.create", target: id });
  // Premier canal, au nom de l'équipe ; numéroté si un canal le porte déjà.
  const base = channelSlug(p.name) || "equipe";
  for (let n = 1; ; n++) {
    const name = n === 1 ? base : `${base}-${n}`;
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`channel:${s.tenantId}:${name}`}))`;
    if (await tx.conversation.findFirst({ where: { kind: "CHANNEL", name }, select: { id: true } })) continue;
    await addChannel(tx, s, name, null, members, id); break;
  }
  return { id };
}
export async function updateTeam(tx: Tx, s: AppSession, id: string, p: { name?: string; description?: string }) {
  await lockTeam(tx, s, id, "manage");
  if (p.name) await freeName(tx, s, p.name, id);
  await tx.team.update({ where: { id }, data: { name: p.name, description: p.description === undefined ? undefined : p.description || null } });
  await audit(tx, { tenantId: s.tenantId, actorId: s.userId, action: "team.update", target: id });
}
/** Rien n'est perdu : canaux, messages et réunions restent, avec les mêmes personnes. */
export async function deleteTeam(tx: Tx, s: AppSession, id: string) {
  await lockTeam(tx, s, id, "manage");
  await tx.conversation.updateMany({ where: { teamId: id }, data: { teamId: null } });
  await tx.meeting.updateMany({ where: { teamId: id }, data: { teamId: null } });
  await tx.team.delete({ where: { id } });
  await audit(tx, { tenantId: s.tenantId, actorId: s.userId, action: "team.delete", target: id });
}
const upcoming = (teamId: string) => ({ teamId, state: "SCHEDULED" as const, startAt: { gt: new Date() } });
/** Un nouveau membre rejoint les canaux de l'équipe et ses réunions à venir. */
export async function addToTeam(tx: Tx, s: AppSession, id: string, memberIds: string[]) {
  const team = await lockTeam(tx, s, id, "manage"), fresh = (await active(tx, [...new Set(memberIds)])).filter((m) => !team.members.some((x) => x.membershipId === m));
  if (!fresh.length) return;
  await tx.teamMember.createMany({ data: fresh.map((membershipId) => ({ tenantId: s.tenantId, teamId: id, membershipId })) });
  const [channels, meetings] = await Promise.all([tx.conversation.findMany({ where: { teamId: id }, select: { id: true, lastSeq: true } }), tx.meeting.findMany({ where: upcoming(id), select: { id: true, hostId: true } })]);
  await tx.conversationMember.createMany({ data: channels.flatMap((c) => fresh.map((membershipId) => ({ tenantId: s.tenantId, conversationId: c.id, membershipId, lastReadSeq: c.lastSeq }))), skipDuplicates: true });
  await tx.meetingInvite.createMany({ data: meetings.flatMap((m) => fresh.filter((x) => x !== m.hostId).map((membershipId) => ({ tenantId: s.tenantId, meetingId: m.id, membershipId }))), skipDuplicates: true });
  for (const m of fresh) await audit(tx, { tenantId: s.tenantId, actorId: s.userId, action: "team.member_add", target: id, detail: { member: m } });
  tell(s, fresh, id);
}
/** Sortir de l'équipe ferme aussitôt ses canaux et retire de ses réunions à venir. */
export async function removeFromTeam(tx: Tx, s: AppSession, id: string, memberId: string) {
  await lockTeam(tx, s, id, memberId === s.membershipId ? "member" : "manage");
  if (!(await tx.teamMember.deleteMany({ where: { teamId: id, membershipId: memberId } })).count) throw notFound("Membre");
  await tx.conversationMember.deleteMany({ where: { membershipId: memberId, conversation: { teamId: id } } });
  await tx.meetingInvite.deleteMany({ where: { membershipId: memberId, meeting: upcoming(id) } });
  await audit(tx, { tenantId: s.tenantId, actorId: s.userId, action: "team.member_remove", target: id, detail: { member: memberId } });
  tell(s, [memberId], id);
}
export async function setLead(tx: Tx, s: AppSession, id: string, memberId: string, lead: boolean) {
  await lockTeam(tx, s, id, "manage");
  if (!(await tx.teamMember.updateMany({ where: { teamId: id, membershipId: memberId }, data: { lead } })).count) throw notFound("Membre");
  await audit(tx, { tenantId: s.tenantId, actorId: s.userId, action: "team.lead", target: id, detail: { member: memberId, lead } });
}

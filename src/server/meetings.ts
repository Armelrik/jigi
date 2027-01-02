import "server-only";
import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { occurrences, type Repeat } from "@/domain/calendar";
import { decideJoin, overtime, tooEarly } from "@/domain/meeting";
import { PLANS, billedMinutes } from "@/domain/plans";
import { meetingIcs } from "@/domain/ics";
import type { JoinResult, MeetingDto, RoomInfo, RoomMessage } from "@/lib/types";
import type { Attendee, Meeting, Prisma } from "@/generated/prisma/client";
import { audit } from "./audit";
import { access, refreshCall, sendMessage } from "./chat";
import { newToken, sha256 } from "./crypto";
import { db, withLookup, withTenant, type Tx } from "./db";
import { translator } from "./i18n";
import { cancelMissed } from "./missed";
import { emailEnabled, sendEmail } from "./email";
import { meetingUrl } from "./env";
import { ApiError, forbidden, notFound, rateLimit } from "./http";
import { applyRights, closeRoom, joinToken, kick, lowerHands, mediaEnabled, openRoom, silence, stopCapture, type Rights, rename } from "./media";
import { pushCallOver, pushMeeting, stopRinging } from "./push";
import { memberChannel, publish } from "./realtime";
import { closeRecordings, recordingReady } from "./recordings";
import { logoInline } from "./pictures";
import type { AppSession } from "./session";
import { teamMembers } from "./teams";

const roomName = (m: { tenantId: string; id: string }) => `${m.tenantId}_${m.id}`;
const CODE = /^[\w-]{22}$/;

export async function monthlyMinutes(tx: Tx, now = new Date()) {
  const from = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  return (await tx.usageEvent.aggregate({ where: { metric: "participant_minutes", occurredAt: { gte: from } }, _sum: { quantity: true } }))._sum.quantity ?? 0;
}

const include = { invites: { include: { membership: { select: { user: { select: { displayName: true, email: true } } } } } } } satisfies Prisma.MeetingInclude;
type Row = Prisma.MeetingGetPayload<{ include: typeof include }>;
async function toDto(tx: Tx, s: AppSession, rows: Row[]): Promise<MeetingDto[]> {
  const hosts = new Map((await tx.membership.findMany({ where: { id: { in: rows.map((r) => r.hostId) } }, include: { user: true } })).map((m) => [m.id, m.user.displayName]));
  const taped = new Map((await tx.recording.groupBy({ by: ["meetingId"], where: { meetingId: { in: rows.map((r) => r.id) }, NOT: { audioEgress: null, videoEgress: null } }, _count: true })).map((r) => [r.meetingId, r._count]));
  const said = new Map((await tx.meetingMessage.groupBy({ by: ["meetingId"], where: { meetingId: { in: rows.map((r) => r.id) } }, _count: true })).map((r) => [r.meetingId, r._count]));
  return rows.map((m) => ({
    messages: said.get(m.id) ?? 0, recordings: taped.get(m.id) ?? 0, teamId: m.teamId,
    id: m.id, title: m.title, description: m.description, kind: m.kind, state: m.state, code: m.code, url: meetingUrl(m.code), startAt: m.startAt.toISOString(), endedAt: m.endedAt?.toISOString() ?? null,
    series: !!m.seriesId, durationMin: m.durationMin, lobby: m.lobby, isHost: m.hostId === s.membershipId, hostName: hosts.get(m.hostId) ?? "", invitees: m.invites.map((i) => ({ id: i.membershipId, name: i.membership.user.displayName, response: i.response })),
    myResponse: m.invites.find((i) => i.membershipId === s.membershipId)?.response ?? null,
  }));
}

/** Réunions de la personne : hôte, conviée, ou déjà participante. Les autres restent invisibles. */
const mineOnly = (s: AppSession): Prisma.MeetingWhereInput => ({ OR: [{ hostId: s.membershipId }, { invites: { some: { membershipId: s.membershipId } } }, { attendees: { some: { membershipId: s.membershipId, state: "ADMITTED" } } }] });
export async function listMeetings(tx: Tx, s: AppSession, scope: "upcoming" | "past") {
  const mine = mineOnly(s);
  const rows = await tx.meeting.findMany({
    where: { AND: [mine, scope === "upcoming" ? { state: { in: ["SCHEDULED", "LIVE"] }, OR: [{ state: "LIVE", startedAt: { gte: new Date(Date.now() - 12 * 3_600_000) } }, { startAt: { gte: new Date(Date.now() - 6 * 3_600_000) } }] } : { state: { in: ["ENDED", "CANCELED"] } }] },
    include, orderBy: { startAt: scope === "upcoming" ? "asc" : "desc" }, take: 50,
  });
  return toDto(tx, s, rows);
}

export async function calendar(tx: Tx, s: AppSession, from: Date, to: Date) {
  const rows = await tx.meeting.findMany({ where: { AND: [{ kind: "SCHEDULED", state: { not: "CANCELED" }, startAt: { gte: from, lt: to } }, mineOnly(s)] }, include, orderBy: { startAt: "asc" }, take: 500 });
  return toDto(tx, s, rows);
}

export interface MeetingInput { kind: "INSTANT" | "SCHEDULED" | "CALL"; title?: string; description?: string; startAt?: string; durationMin?: number; inviteeIds?: string[]; guestEmails?: string[]; lobby?: boolean; recordable?: boolean; audioOnly?: boolean; conversationId?: string; /** Toute l'équipe est conviée. */ teamId?: string; repeat?: { every: Repeat; count: number; timezone: string } }

export async function createMeeting(s: AppSession, p: MeetingInput) {
  if (p.guestEmails?.length && emailEnabled() && !s.emailVerified) throw new ApiError(403, "unverified", "Confirmez votre adresse e-mail avant d'inviter des personnes externes.");
  // Chaque date a son propre lien : un invité externe devrait en recevoir autant.
  if (p.repeat && (p.kind !== "SCHEDULED" || p.guestEmails?.length)) throw new ApiError(422, "repeat", "Une réunion répétée ne peut inviter que des membres de l'espace. Partagez ensuite le lien de chaque date.");
  const { dto, mails, more } = await withTenant(s.tenantId, async (tx) => {
    let ids = [...new Set(p.inviteeIds ?? [])].filter((i) => i !== s.membershipId);
    if (p.kind === "CALL") {
      if (!p.conversationId) throw new ApiError(422, "invalid", "Conversation manquante.");
      const { conv, member } = await access(tx, s, p.conversationId);
      if (!member) throw forbidden("Rejoignez le canal pour lancer un appel.");
      await tx.$queryRaw`SELECT id FROM conversations WHERE id = ${conv.id}::uuid FOR UPDATE`;
      // Un seul appel en cours par conversation : la deuxième personne rejoint le premier.
      const live = await tx.meeting.findFirst({ where: { conversationId: conv.id, kind: "CALL", state: { in: ["SCHEDULED", "LIVE"] }, startAt: { gte: new Date(Date.now() - 12 * 3_600_000) } }, include });
      if (live) return { dto: (await toDto(tx, s, [live]))[0]!, mails: [], more: 0 };
      ids = (await tx.conversationMember.findMany({ where: { conversationId: conv.id, NOT: { membershipId: s.membershipId } } })).map((m) => m.membershipId);
      p = { ...p, title: conv.kind === "DM" || !conv.name ? "Appel" : conv.kind === "GROUP" ? `Appel · ${conv.name}` : `Appel · #${conv.name}` };
    }
    if (p.teamId) ids = [...new Set([...ids, ...(await teamMembers(tx, s, p.teamId))])].filter((i) => i !== s.membershipId);
    const valid = await tx.membership.findMany({ where: { id: { in: ids }, status: "ACTIVE" }, select: { id: true } });
    const startAt = p.kind === "SCHEDULED" ? new Date(p.startAt ?? "") : new Date();
    if (Number.isNaN(startAt.getTime())) throw new ApiError(422, "invalid", "Date de réunion invalide.");
    if (p.kind === "SCHEDULED" && startAt.getTime() < Date.now() - 5 * 60_000) throw new ApiError(422, "past", "La date choisie est déjà passée.");
    const dates = p.repeat ? occurrences(startAt, p.repeat.every, p.repeat.count, p.repeat.timezone) : [startAt], seriesId = dates.length > 1 ? randomUUID() : null, all = dates.map((startAt) => ({ id: randomUUID(), startAt })), id = all[0]!.id;
    await tx.meeting.createMany({ data: all.map(({ id, startAt }) => ({
      id, seriesId, tenantId: s.tenantId, hostId: s.membershipId, kind: p.kind, title: p.title?.trim() || "Réunion", description: p.description?.trim() || null, code: newToken(16), startAt, durationMin: p.durationMin ?? 30,
      timezone: s.timezone, lobby: p.lobby ?? true, recordable: p.recordable ?? true, audioOnly: p.audioOnly ?? false, teamId: p.teamId, conversationId: p.kind === "CALL" ? p.conversationId : null,
    })) });
    await tx.meetingInvite.createMany({ data: all.flatMap((m) => valid.map((v) => ({ tenantId: s.tenantId, meetingId: m.id, membershipId: v.id }))) });
    if (p.kind === "CALL") await sendMessage(tx, s, p.conversationId!, { clientId: randomUUID(), body: p.audioOnly ? "Appel audio" : "Appel vidéo", meetingId: id });
    await audit(tx, { tenantId: s.tenantId, actorId: s.userId, action: "meeting.create", target: id, detail: { kind: p.kind } });
    publish(valid.map((v) => memberChannel(s.tenantId, v.id)), { tenantId: s.tenantId, type: "meeting.state_changed", entityId: id });
    if (p.kind !== "CALL") pushMeeting(s.tenantId, id, "invite"); // un appel prévient par son message
    const row = await tx.meeting.findUniqueOrThrow({ where: { id }, include });
    return { dto: (await toDto(tx, s, [row]))[0]!, mails: p.kind === "SCHEDULED" ? [...row.invites.flatMap((i) => i.membership.user.email ?? []), ...(p.guestEmails ?? [])] : [], more: all.length - 1 };
  });
  const sent = await Promise.all([...new Set(mails)].map((to) => mailMeeting(to, dto, s, "Invitation", more)));
  return { meeting: dto, emailsSent: sent.filter(Boolean).length };
}

/** Chacun reçoit le message dans sa langue ; un invité externe, dans celle de l'organisateur. `more` : autres dates de la série. */
async function mailMeeting(to: string, m: MeetingDto, s: AppSession, what: "Invitation" | "Modification" | "Annulation", more = 0) {
  const { t, locale } = translator((await db().user.findUnique({ where: { email: to }, select: { locale: true } }))?.locale ?? s.locale), canceled = what === "Annulation";
  const when = new Intl.DateTimeFormat(locale, { dateStyle: "full", timeStyle: "short", timeZone: s.timezone }).format(new Date(m.startAt));
  const series = !more ? "" : canceled ? t("Les dates suivantes de la série sont annulées aussi.") : more > 1 ? t`Et ${more} autres dates, dans votre agenda Jigi.` : t("Et une autre date, dans votre agenda Jigi.");
  return sendEmail({
    to, subject: `${t(what)} : ${m.title}`, button: canceled ? t("Ouvrir Jigi") : t("Rejoindre la réunion"), url: m.url,
    intro: `${canceled ? t`${s.name} (${s.tenantName}) a annulé la réunion « ${m.title} ».` : t`${s.name} (${s.tenantName}) vous invite à la réunion « ${m.title} ».`}\n${when} (${s.timezone}), ${m.durationMin} min.${series && `\n${series}`}`,
    note: t("Ce lien est personnel : ne le partagez qu'avec les participants."),
    ics: meetingIcs({ ...m, startAt: new Date(m.startAt), canceled }),
  });
}

async function ownMeeting(tx: Tx, s: AppSession, id: string) {
  const m = await tx.meeting.findFirst({ where: { id, OR: [{ hostId: s.membershipId }, { invites: { some: { membershipId: s.membershipId } } }] }, include });
  if (!m) throw notFound("Réunion");
  return m;
}
export async function updateMeeting(s: AppSession, id: string, p: { title?: string; description?: string; startAt?: string; durationMin?: number; cancel?: boolean; following?: boolean }) {
  const dto = await withTenant(s.tenantId, async (tx) => {
    const m = await ownMeeting(tx, s, id);
    if (m.hostId !== s.membershipId) throw forbidden("Seul l'organisateur peut modifier la réunion.");
    if (m.state !== "SCHEDULED") throw new ApiError(409, "state", "Cette réunion a déjà commencé ou est terminée.");
    if (p.startAt && !p.cancel && new Date(p.startAt).getTime() < Date.now() - 5 * 60_000) throw new ApiError(422, "past", "La date choisie est déjà passée.");
    const row = await tx.meeting.update({ where: { id }, include, data: p.cancel ? { state: "CANCELED", endedAt: new Date() } : { title: p.title, description: p.description === undefined ? undefined : p.description || null, startAt: p.startAt ? new Date(p.startAt) : undefined, remindedAt: p.startAt ? null : undefined, durationMin: p.durationMin } });
    const next = p.cancel && p.following && m.seriesId ? { seriesId: m.seriesId, state: "SCHEDULED" as const, startAt: { gt: m.startAt } } : null, more = next ? (await tx.meeting.updateMany({ where: next, data: { state: "CANCELED", endedAt: new Date() } })).count : 0;
    // Une nouvelle date redemande une réponse.
    if (p.startAt && !p.cancel) await tx.meetingInvite.updateMany({ where: { meetingId: id }, data: { response: "PENDING" } });
    await audit(tx, { tenantId: s.tenantId, actorId: s.userId, action: p.cancel ? "meeting.cancel" : "meeting.update", target: id });
    publish(m.invites.map((i) => memberChannel(s.tenantId, i.membershipId)), { tenantId: s.tenantId, type: "meeting.state_changed", entityId: id });
    pushMeeting(s.tenantId, id, p.cancel ? "cancel" : "update");
    return { more, d: (await toDto(tx, s, [row]))[0]!, mails: row.invites.flatMap((i) => i.membership.user.email ?? []) };
  });
  await Promise.all(dto.mails.map((to) => mailMeeting(to, dto.d, s, p.cancel ? "Annulation" : "Modification", dto.more)));
  return dto.d;
}
export async function respond(s: AppSession, id: string, response: "ACCEPTED" | "DECLINED" | "TENTATIVE") {
  await withTenant(s.tenantId, async (tx) => {
    const { count } = await tx.meetingInvite.updateMany({ where: { meetingId: id, membershipId: s.membershipId }, data: { response } });
    if (!count) throw notFound("Invitation");
  });
}
export const icsFor = (s: AppSession, id: string) => withTenant(s.tenantId, async (tx) => {
  const m = await ownMeeting(tx, s, id);
  return meetingIcs({ ...m, url: meetingUrl(m.code), canceled: m.state === "CANCELED" });
});

// ── Entrée dans la salle ────────────────────────────────────────────

const guestCookie = (id: string) => `${process.env.NODE_ENV === "production" ? "__Host-" : ""}jigi_g_${id}`;

async function locate(code: string) {
  const m = CODE.test(code) ? await withLookup(code, (tx) => tx.meeting.findFirst({ where: { code }, select: { id: true, tenantId: true } })) : null;
  if (!m) throw notFound("Réunion");
  return m;
}
async function whoAmI(tx: Tx, m: { id: string; tenantId: string }, s: AppSession | null) {
  const member = s ? await tx.membership.findFirst({ where: { tenantId: m.tenantId, userId: s.userId, status: "ACTIVE" }, include: { user: true } }) : null;
  const raw = member ? null : (await cookies()).get(guestCookie(m.id))?.value;
  const attendee = member
    ? await tx.attendee.findUnique({ where: { meetingId_membershipId: { meetingId: m.id, membershipId: member.id } } })
    : raw ? await tx.attendee.findFirst({ where: { meetingId: m.id, guestTokenHash: sha256(raw) } }) : null;
  return { member, attendee };
}
const lead = (a: { role: string }) => a.role === "HOST" || a.role === "COHOST";
const rights = (m: Meeting, a: Attendee): Rights => ({ role: a.role, audioOnly: m.audioOnly, mic: m.micsOpen || a.canSpeak || lead(a), share: m.shareOpen || lead(a) });
const isHost = (m: Meeting, a: Attendee | null, memberId?: string) => m.hostId === memberId || a?.role === "HOST" || a?.role === "COHOST";

/** État de la salle, lu avant l'entrée puis régulièrement pendant la réunion. Applique la durée maximale de l'offre. */
export async function roomLogo(code: string) { const { tenantId } = await locate(code); return withTenant(tenantId, logoInline); }
export async function roomInfo(code: string, s: AppSession | null): Promise<RoomInfo> {
  const ref = await locate(code);
  const { info, expired, cut } = await withTenant(ref.tenantId, async (tx) => {
    let m = await tx.meeting.findUniqueOrThrow({ where: { id: ref.id } });
    const org = await tx.organization.findUniqueOrThrow({ where: { id: m.tenantId } });
    const max = PLANS[org.plan].maxDuration;
    const expired = m.state === "LIVE" && overtime(m.startedAt, max, new Date());
    if (expired) m = await finish(tx, m);
    let rec = m.state === "LIVE" ? await tx.recording.findFirst({ where: { meetingId: m.id, state: { in: ["STARTING", "RECORDING"] } } }) : null;
    const cut = rec?.stopBy && rec.stopBy < new Date() ? await closeRecordings(tx, m.id) : [];
    if (cut.length) rec = null;
    const { member, attendee } = await whoAmI(tx, m, s);
    const host = isHost(m, attendee, member?.id);
    const hostUser = await tx.membership.findUnique({ where: { id: m.hostId }, include: { user: true } });
    const waiting = host && m.state !== "ENDED" ? await tx.attendee.findMany({ where: { meetingId: m.id, state: "WAITING", createdAt: { gte: new Date(Date.now() - 12 * 3_600_000) } }, orderBy: { createdAt: "asc" } }) : [];
    const faces = member && m.state === "LIVE" ? await tx.attendee.findMany({ where: { meetingId: m.id, state: { in: ["ADMITTED", "WAITING"] }, membershipId: { not: null } }, select: { id: true, membershipId: true } }) : [];
    const pictures = new Map(faces.length ? (await tx.picture.findMany({ where: { membershipId: { in: faces.map((f) => f.membershipId!) } }, select: { id: true, membershipId: true } })).map((p) => [p.membershipId, p.id]) : []);
    const speakers = host && !m.micsOpen ? await tx.attendee.findMany({ where: { meetingId: m.id, canSpeak: true }, select: { id: true } }) : [];
    const info: RoomInfo = {
      micsOpen: m.micsOpen, shareOpen: m.shareOpen, speakers: speakers.map((x) => x.id),
      photos: Object.fromEntries(faces.flatMap((f) => { const p = pictures.get(f.membershipId); return p ? [[f.id, p]] : []; })),
      title: m.title, org: org.name, hostName: hostUser?.user.displayName ?? "", state: m.state, startAt: m.startAt.toISOString(), kind: m.kind, audioOnly: m.audioOnly,
      me: { memberName: member ? attendee?.displayName ?? member.user.displayName : null, avatar: member?.user.avatar ?? null, attendee: attendee?.state ?? null, isHost: host }, meetingId: host ? m.id : null, locked: m.locked, lobby: m.lobby,
      endsAt: m.startedAt && m.state === "LIVE" ? new Date(m.startedAt.getTime() + max * 60_000).toISOString() : null,
      recording: rec && { on: rec.state === "RECORDING", video: rec.video }, canRecord: host && !!member && m.recordable && recordingReady(org), canTranscribe: host && org.aiEnabled && PLANS[org.plan].ai,
      waiting: waiting.map((w) => ({ id: w.id, name: w.displayName, guest: !w.membershipId })), mediaReady: mediaEnabled(),
    };
    return { info, expired, cut };
  });
  if (expired) await closeRoom(roomName(ref));
  await Promise.all(cut.map(stopCapture));
  return info;
}

export async function joinMeeting(code: string, s: AppSession | null, guestName?: string): Promise<JoinResult> {
  if (!mediaEnabled()) throw new ApiError(503, "media_unavailable", "Les appels ne sont pas encore configurés sur cet espace.");
  const ref = await locate(code);
  const r = await withTenant(ref.tenantId, async (tx) => {
    await tx.$queryRaw`SELECT id FROM meetings WHERE id = ${ref.id}::uuid FOR UPDATE`;
    const m = await tx.meeting.findUniqueOrThrow({ where: { id: ref.id }, include: { invites: true } });
    const { member, attendee } = await whoAmI(tx, m, s);
    const host = isHost(m, attendee, member?.id);
    let decision = decideJoin({ state: m.state, locked: m.locked, lobby: m.lobby, previous: attendee?.state ?? null, member: member ? { isHost: host, isInvited: m.invites.some((i) => i.membershipId === member.id) } : null });
    if (decision === "refused") {
      if (m.state === "ENDED" || m.state === "CANCELED") throw new ApiError(410, "ended", m.state === "ENDED" ? "Cette réunion est terminée." : "Cette réunion a été annulée.");
      throw new ApiError(403, "refused", m.locked && !attendee ? "L'hôte a verrouillé la réunion." : "L'accès à cette réunion vous a été refusé.");
    }
    if (!host && m.state === "SCHEDULED" && tooEarly(m.startAt, new Date())) throw new ApiError(425, "too_early", "La réunion n'est pas encore ouverte. Revenez 15 minutes avant l'heure prévue.");
    // Un invité externe n'ouvre jamais la salle : il attend l'hôte.
    if (!member && m.state === "SCHEDULED" && decision === "direct") decision = "lobby";
    // Un nom changé pendant cette réunion y reste après une coupure.
    const name = member ? attendee?.displayName ?? member.user.displayName : guestName?.trim();
    if (!name) throw new ApiError(422, "name", "Indiquez votre nom.");

    let a = attendee;
    const state = decision === "lobby" ? "WAITING" as const : "ADMITTED" as const;
    if (a) a = await tx.attendee.update({ where: { id: a.id }, data: { state, displayName: name } });
    else {
      const secret = member ? null : newToken();
      a = await tx.attendee.create({ data: { tenantId: m.tenantId, meetingId: m.id, membershipId: member?.id, displayName: name, guestTokenHash: secret && sha256(secret), role: member ? (m.hostId === member.id ? "HOST" : "PARTICIPANT") : "GUEST", state } });
      if (secret) (await cookies()).set(guestCookie(m.id), secret, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 12 * 3600 });
    }
    if (decision === "lobby") {
      publish([memberChannel(m.tenantId, m.hostId)], { tenantId: m.tenantId, type: "meeting.state_changed", entityId: m.id });
      return { a, m, open: false, plan: null };
    }
    const org = await tx.organization.findUniqueOrThrow({ where: { id: m.tenantId } });
    const plan = PLANS[org.plan];
    if (m.state === "SCHEDULED") {
      // Le quota bloque l'ouverture d'une nouvelle salle, jamais une réunion en cours.
      if (plan.minutes !== null && (await monthlyMinutes(tx)) >= plan.minutes) throw new ApiError(402, "quota", "Le quota mensuel de minutes de votre organisation est atteint. Contactez votre administrateur.");
      await tx.meeting.update({ where: { id: m.id }, data: { state: "LIVE", startedAt: new Date() } });
      await audit(tx, { tenantId: m.tenantId, actorId: s?.userId ?? null, action: "meeting.start", target: m.id });
    }
    if (m.kind === "CALL" && member && !host) stopRinging(member.userId, m.id);
    return { a, m, open: true, plan };
  });
  if (!r.open) return { state: "waiting" };
  try { await openRoom(roomName(r.m), r.plan!.room); } catch { throw new ApiError(503, "media_unavailable", "Le service vidéo ne répond pas. Réessayez dans un instant."); }
  return { state: "admitted", attendeeId: r.a.id, ...(await joinToken({ room: roomName(r.m), identity: r.a.id, name: r.a.displayName, ...rights(r.m, r.a) })) };
}

// ── Discussion de la réunion ────────────────────────────────────────

async function readMessages(tx: Tx, meetingId: string, own: string | null): Promise<RoomMessage[]> {
  const rows = (await tx.meetingMessage.findMany({ where: { meetingId }, include: { attendee: true }, orderBy: { createdAt: "desc" }, take: 1000 })).reverse();
  return rows.map((r) => ({ id: r.id, name: r.attendee.displayName, text: r.body, at: r.createdAt.toISOString(), own: r.attendeeId === own }));
}
/** Seules les personnes admises lisent et écrivent, tant que la réunion est ouverte. */
async function inRoom(tx: Tx, id: string, s: AppSession | null) {
  const m = await tx.meeting.findUniqueOrThrow({ where: { id } }), { attendee } = await whoAmI(tx, m, s);
  if (attendee?.state !== "ADMITTED" || m.state !== "LIVE") throw forbidden("Vous n'êtes pas dans cette réunion.");
  return attendee;
}
export async function roomMessages(code: string, s: AppSession | null) { const ref = await locate(code); return withTenant(ref.tenantId, async (tx) => readMessages(tx, ref.id, (await inRoom(tx, ref.id, s)).id)); }
/** Nouveau nom, pour cette réunion seulement : le compte ne change pas. Personne ne prend celui d'un membre présent. */
export async function renameInRoom(code: string, s: AppSession | null, name: string) {
  const ref = await locate(code), a = await withTenant(ref.tenantId, (tx) => inRoom(tx, ref.id, s));
  await rateLimit(`nom:${a.id}`, 10, 1);
  await withTenant(ref.tenantId, async (tx) => {
    const others = await tx.attendee.findMany({ where: { meetingId: ref.id, id: { not: a.id }, membershipId: { not: null }, state: "ADMITTED" }, select: { displayName: true } }), flat = (x: string) => x.normalize("NFD").replace(/\p{M}/gu, "").replace(/\s+/g, " ").trim().toLowerCase();
    if (others.some((o) => flat(o.displayName) === flat(name))) throw new ApiError(409, "name_taken", "Une autre personne porte déjà ce nom dans la réunion.");
    await tx.attendee.update({ where: { id: a.id }, data: { displayName: name } });
  });
  await rename(roomName(ref), a.id, name);
}
export async function sayInRoom(code: string, s: AppSession | null, p: { id: string; body: string }) {
  const ref = await locate(code), a = await withTenant(ref.tenantId, (tx) => inRoom(tx, ref.id, s));
  await rateLimit(`salle:${a.id}`, 60, 1);
  await withTenant(ref.tenantId, (tx) => tx.meetingMessage.createMany({ data: [{ id: p.id, tenantId: ref.tenantId, meetingId: ref.id, attendeeId: a.id, body: p.body }], skipDuplicates: true }));
}
export const meetingMessages = (s: AppSession, id: string) => withTenant(s.tenantId, async (tx) => {
  const m = await tx.meeting.findFirst({ where: { AND: [{ id }, mineOnly(s)] }, include: { attendees: { where: { membershipId: s.membershipId } } } });
  if (!m || m.attendees[0]?.state === "REMOVED") throw notFound("Réunion");
  return readMessages(tx, id, m.attendees[0]?.id ?? null);
});

async function finish(tx: Tx, m: Meeting) {
  const done = await tx.meeting.update({ where: { id: m.id }, data: { state: "ENDED", endedAt: new Date() } });
  await tx.attendee.updateMany({ where: { meetingId: m.id, state: "WAITING" }, data: { state: "DENIED" } });
  await closeRecordings(tx, m.id); // la fermeture de la salle termine la capture
  await refreshCall(tx, m.tenantId, m.id);
  if (m.kind === "CALL") pushCallOver(m.tenantId, m.id);
  return done;
}

export type Control = "admit" | "deny" | "remove" | "cohost" | "lock" | "unlock" | "lobby_on" | "lobby_off" | "end" | "mute" | "mute_all" | "camera_off" | "stop_share" | "lower_hands" | "mics_open" | "mics_closed" | "share_open" | "share_closed" | "speak" | "unspeak";
const SILENCE = { mute: "mic", camera_off: "camera", stop_share: "share" } as const;
/** Commandes de l'hôte et des co-hôtes. Aucune commande n'active un micro ou une caméra à distance. */
export async function controlMeeting(s: AppSession, id: string, action: Control, attendeeId?: string) {
  const after = await withTenant(s.tenantId, async (tx) => {
    let m = await tx.meeting.findUnique({ where: { id } });
    const me = await tx.attendee.findUnique({ where: { meetingId_membershipId: { meetingId: id, membershipId: s.membershipId } } });
    if (!m || (!me && m.hostId !== s.membershipId)) throw notFound("Réunion");
    if (!isHost(m, me, s.membershipId)) throw forbidden("Réservé à l'hôte de la réunion.");
    let out: { kick?: string; close?: boolean; hands?: boolean; silence?: { ids: string[]; what: "mic" | "camera" | "share" }; rights?: (Rights & { identity: string })[] } = {};
    const others = () => tx.attendee.findMany({ where: { meetingId: id, state: "ADMITTED" } });
    if (action === "end") { await finish(tx, m); out = { close: true }; }
    else if (action === "lock" || action === "unlock") await tx.meeting.update({ where: { id }, data: { locked: action === "lock" } });
    else if (action === "lobby_on" || action === "lobby_off") await tx.meeting.update({ where: { id }, data: { lobby: action === "lobby_on" } });
    else if (action === "lower_hands") out = { hands: true };
    else if (action === "mute_all") out = { silence: { what: "mic", ids: (await others()).filter((a) => !lead(a) && a.id !== me?.id).map((a) => a.id) } };
    else if (action === "mics_open" || action === "mics_closed" || action === "share_open" || action === "share_closed") {
      m = await tx.meeting.update({ where: { id }, data: action.startsWith("mics") ? { micsOpen: action === "mics_open" } : { shareOpen: action === "share_open" } });
      if (action === "mics_closed") await tx.attendee.updateMany({ where: { meetingId: id }, data: { canSpeak: false } });
      out = { rights: (await others()).map((a) => ({ identity: a.id, ...rights(m!, a) })) };
    }
    else {
      const a = attendeeId ? await tx.attendee.findFirst({ where: { id: attendeeId, meetingId: id } }) : null;
      if (!a) throw notFound("Participant");
      if (a.membershipId === m.hostId) throw forbidden("L'organisateur ne peut pas être modifié.");
      if (action === "cohost") {
        if (!a.membershipId) throw forbidden("Un invité externe ne peut pas être co-hôte.");
        out = { rights: [{ identity: a.id, ...rights(m, await tx.attendee.update({ where: { id: a.id }, data: { role: "COHOST" } })) }] };
      } else if (action === "speak" || action === "unspeak") out = { rights: [{ identity: a.id, ...rights(m, await tx.attendee.update({ where: { id: a.id }, data: { canSpeak: action === "speak" } })) }] };
      else if (action === "mute" || action === "camera_off" || action === "stop_share") out = { silence: { ids: [a.id], what: SILENCE[action] } };
      else await tx.attendee.update({ where: { id: a.id }, data: { state: action === "admit" ? "ADMITTED" : action === "deny" ? "DENIED" : "REMOVED" } });
      if (action === "remove") {
        out = { kick: a.id };
        // Sans salle d'attente, un invité exclu reviendrait sous un autre nom.
        if (!a.membershipId) await tx.meeting.update({ where: { id }, data: { lobby: true } });
      }
    }
    await audit(tx, { tenantId: s.tenantId, actorId: s.userId, action: `meeting.${action}`, target: attendeeId ?? id });
    return { ...out, room: roomName(m) };
  });
  if (after.kick) await kick(after.room, after.kick);
  if (after.close) await closeRoom(after.room);
  if (after.rights) await applyRights(after.room, after.rights);
  if (after.silence) await silence(after.room, after.silence.ids, after.silence.what);
  if (after.hands) await lowerHands(after.room);
}

/** Coupe les sessions média d'un membre révoqué, et son e-mail encore programmé. */
export async function evictMember(tenantId: string, membershipId: string) {
  const rows = await withTenant(tenantId, async (tx) => {
    const live = await tx.attendee.findMany({ where: { membershipId, meeting: { state: "LIVE" } }, include: { meeting: true } });
    await tx.attendee.updateMany({ where: { id: { in: live.map((l) => l.id) } }, data: { state: "REMOVED" } });
    return live;
  });
  await Promise.all([...rows.map((r) => kick(roomName(r.meeting), r.id)), cancelMissed(tenantId, membershipId)]);
}

// ── Événements LiveKit ──────────────────────────────────────────────

export interface MediaEvent { id: string; type: string; room: string; identity?: string; sid?: string; joinedAt?: number; at: number }
/** Présence et consommation, à partir des seuls événements signés. Rejouable sans effet : reçu + référence uniques. */
export async function applyMediaEvent(e: MediaEvent) {
  const [tenantId, meetingId] = e.room.split("_");
  if (!tenantId || !meetingId) return;
  // Le service d'enregistrement entre aussi dans la salle : ce n'est ni un intrus, ni une personne à compter.
  if (e.identity && !/^[0-9a-f-]{36}$/.test(e.identity)) return;
  const intruder = await withTenant(tenantId, async (tx) => {
    const { count } = await tx.externalReceipt.createMany({ data: [{ provider: "livekit", eventId: e.id }], skipDuplicates: true });
    const m = count ? await tx.meeting.findUnique({ where: { id: meetingId } }) : null;
    if (!m) return false;
    const joined = new Date((e.joinedAt || e.at) * 1000), at = new Date(e.at * 1000);
    // Un jeton délivré avant une exclusion ou la fin de la réunion reste valable quelques minutes : on coupe à l'arrivée.
    if (e.type === "participant_joined" && e.identity && (m.state !== "LIVE" || !(await tx.attendee.count({ where: { id: e.identity, meetingId, state: "ADMITTED" } })))) return true;
    if (e.type === "participant_joined" && e.identity) await tx.attendee.updateMany({ where: { id: e.identity, meetingId }, data: { present: true, joinedAt: joined, leftAt: null } });
    if (e.type === "participant_left" && e.identity && e.sid) {
      // Une reconnexion remplace l'ancienne connexion : son départ tardif n'efface pas la nouvelle présence.
      await tx.attendee.updateMany({ where: { id: e.identity, meetingId, OR: [{ joinedAt: null }, { joinedAt: { lte: joined } }] }, data: { present: false, leftAt: at } });
      await tx.usageEvent.createMany({ data: [{ tenantId, metric: "participant_minutes", quantity: billedMinutes(joined, at), providerRef: `livekit:${e.sid}`, occurredAt: at }], skipDuplicates: true });
    }
    // Salle vide : un appel ou une réunion immédiate se termine ; une réunion planifiée reste ouverte jusqu'à son heure de fin.
    if (e.type === "room_finished" && m.state === "LIVE" && (m.kind !== "SCHEDULED" || at.getTime() >= m.startAt.getTime() + m.durationMin * 60_000)) await finish(tx, m);
    return false;
  });
  if (intruder) await kick(e.room, e.identity!);
}

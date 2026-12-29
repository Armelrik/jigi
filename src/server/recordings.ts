import "server-only";
import { randomUUID } from "node:crypto";
import { after } from "next/server";
import { emptyMinutes, transcriptText, type Minutes, type Segment } from "@/domain/minutes";
import { wantsPush } from "@/domain/notify";
import { PLANS } from "@/domain/plans";
import { disposition, cleanName } from "@/domain/files";
import type { RecordingDto, ReportDto } from "@/lib/types";
import type { Meeting, Organization, Prisma, Recording } from "@/generated/prisma/client";
import { aiConfig } from "./ai";
import { audit } from "./audit";
import { createMeetingActions, meetingActions, type ActionInput } from "./daily";
import { withTenant, type Tx } from "./db";
import { deliver, emailEnabled } from "./email";
import { appUrl } from "./env";
import { storageUsed } from "./files";
import { ApiError, forbidden, notFound } from "./http";
import { translator } from "./i18n";
import { lookCapture, mediaEnabled, startCapture, stopCapture, type CaptureEnd } from "./media";
import { link, sendPush, type Send } from "./push";
import { memberChannel, publish } from "./realtime";
import type { AppSession } from "./session";
import { downloadUrl, removeObject, storageConfig, storedSize } from "./storage";
import { advance } from "./transcripts";

const MIN = 60_000, NOTICE = 6_000;
export const recordingKey = (r: { tenantId: string; id: string }, video: boolean) => `${r.tenantId}/rec-${r.id}.${video ? "mp4" : "mp3"}`;
const room = (m: { tenantId: string; id: string }) => `${m.tenantId}_${m.id}`;
const LIVE = { state: { in: ["STARTING", "RECORDING"] as ("STARTING" | "RECORDING")[] } };
export const recordingReady = (o: Pick<Organization, "plan" | "recordingEnabled">) => o.recordingEnabled && PLANS[o.plan].recording !== 0 && !!storageConfig() && mediaEnabled();
export const aiReady = (o: Pick<Organization, "plan" | "aiEnabled">) => !!aiConfig() && o.aiEnabled && PLANS[o.plan].ai;
const orgOf = (tx: Tx, id: string) => tx.organization.findUniqueOrThrow({ where: { id } });
export async function recordedMinutes(tx: Tx, now = new Date()) {
  return (await tx.usageEvent.aggregate({ where: { metric: "recording_minutes", occurredAt: { gte: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)) } }, _sum: { quantity: true } }))._sum.quantity ?? 0;
}

// ── Capture ─────────────────────────────────────────────────────────

async function hostOf(tx: Tx, s: AppSession, meetingId: string) {
  const m = await tx.meeting.findUnique({ where: { id: meetingId } }), me = await tx.attendee.findUnique({ where: { meetingId_membershipId: { meetingId, membershipId: s.membershipId } } });
  if (!m || (!me && m.hostId !== s.membershipId)) throw notFound("Réunion");
  if (m.hostId !== s.membershipId && !(me?.state === "ADMITTED" && (me.role === "HOST" || me.role === "COHOST"))) throw forbidden("Réservé à l'hôte de la réunion.");
  return m;
}

/** L'annonce s'affiche chez tous les participants quelques secondes avant que la capture ne commence. */
export async function startRecording(s: AppSession, meetingId: string, p: { video: boolean; transcribe: boolean }) {
  const { r, m } = await withTenant(s.tenantId, async (tx) => {
    const m = await hostOf(tx, s, meetingId), org = await orgOf(tx, s.tenantId), plan = PLANS[org.plan];
    if (!recordingReady(org)) throw new ApiError(403, "recording_off", "L'enregistrement n'est pas activé pour votre espace.");
    if (!m.recordable) throw new ApiError(403, "not_recordable", "L'organisateur a interdit l'enregistrement de cette réunion.");
    if (m.state !== "LIVE") throw new ApiError(409, "state", "La réunion n'est pas en cours.");
    // Deux réunions ne peuvent pas entamer ensemble les dernières minutes.
    await tx.$queryRaw`SELECT id FROM organizations WHERE id = ${s.tenantId}::uuid FOR UPDATE`;
    await tx.recording.deleteMany({ where: { state: { in: ["STARTING", "FAILED"] }, audioEgress: null, videoEgress: null, createdAt: { lt: new Date(Date.now() - 2 * MIN) } } });
    const active = await tx.recording.findMany({ where: LIVE });
    if (active.some((x) => x.meetingId === meetingId)) throw new ApiError(409, "recording", "L'enregistrement est déjà en cours.");
    const left = plan.recording === null ? null : plan.recording - (await recordedMinutes(tx)) - active.reduce((n, x) => n + Math.ceil((Date.now() - x.createdAt.getTime()) / MIN), 0);
    if (left !== null && left <= 0) throw new ApiError(402, "recording_quota", "Le quota mensuel d'enregistrement de votre organisation est atteint.");
    if (plan.storage !== null && (await storageUsed(tx)) >= plan.storage) throw new ApiError(409, "quota", "L'espace de stockage de votre organisation est plein. Supprimez d'anciens fichiers ou changez d'offre.");
    const r = await tx.recording.create({ data: { id: randomUUID(), tenantId: s.tenantId, meetingId, startedBy: s.membershipId, video: p.video && !m.audioOnly, transcribe: p.transcribe && aiReady(org), stopBy: left === null ? null : new Date(Date.now() + left * MIN) } });
    await audit(tx, { tenantId: s.tenantId, actorId: s.userId, action: "recording.start", target: meetingId, detail: { video: r.video } });
    return { r, m };
  });
  await new Promise((ok) => setTimeout(ok, NOTICE));
  const drop = () => withTenant(s.tenantId, (tx) => tx.recording.deleteMany({ where: { id: r.id } }));
  // Arrêté, ou réunion terminée, pendant l'annonce : rien n'a été capté.
  if ((await withTenant(s.tenantId, (tx) => tx.recording.findUnique({ where: { id: r.id } })))?.state !== "STARTING") { await drop(); return { started: false }; }
  const [sound, image] = await Promise.allSettled([startCapture(room(m), recordingKey(r, false), false), r.video ? startCapture(room(m), recordingKey(r, true), true) : Promise.resolve(null)]);
  const audioEgress = sound.status === "fulfilled" ? sound.value : null, videoEgress = image.status === "fulfilled" ? image.value : null, ids = [audioEgress, videoEgress].filter((x) => x !== null);
  for (const x of [sound, image]) if (x.status === "rejected") console.error(JSON.stringify({ at: "egress-start", error: String((x.reason as Error)?.message).slice(0, 160) }));
  if (!ids.length) { await drop(); throw new ApiError(503, "recording_failed", "L'enregistrement n'a pas pu démarrer. Réessayez dans un instant."); }
  const missing = !audioEgress ? "audio" as const : r.video && !videoEgress ? "video" as const : undefined;
  const ended = await withTenant(s.tenantId, async (tx) => {
    const data = { audioEgress, videoEgress, audioSize: audioEgress ? null : 0, videoSize: videoEgress ? null : 0, checkedAt: new Date() };
    if ((await tx.recording.updateMany({ where: { id: r.id, state: "STARTING" }, data: { ...data, state: "RECORDING" } })).count) return false;
    await tx.recording.updateMany({ where: { id: r.id }, data: { ...data, state: "PROCESSING" } }); return true;
  });
  if (ended) await Promise.all(ids.map(stopCapture));
  return { started: !ended, missing };
}
/** Marque la fin de la capture ; le fichier arrive ensuite. Renvoie ce qu'il faut arrêter une fois la transaction validée. */
export async function closeRecordings(tx: Tx, meetingId: string): Promise<string[]> {
  const rows = await tx.recording.findMany({ where: { meetingId, ...LIVE } }), now = new Date();
  for (const r of rows) await tx.recording.update({ where: { id: r.id }, data: { state: r.state === "STARTING" ? "FAILED" : "PROCESSING", endedAt: now, checkedAt: now } });
  return rows.flatMap((r) => [r.audioEgress, r.videoEgress].filter((x) => x !== null));
}
export async function stopRecording(s: AppSession, meetingId: string) {
  const ids = await withTenant(s.tenantId, async (tx) => { await hostOf(tx, s, meetingId); await audit(tx, { tenantId: s.tenantId, actorId: s.userId, action: "recording.stop", target: meetingId }); return closeRecordings(tx, meetingId); });
  await Promise.all(ids.map(stopCapture));
}

/** Fin d'un fichier, annoncée par un événement signé ou relue auprès du service. Rejouable sans effet. */
export async function applyCapture(tenantId: string, e: Pick<CaptureEnd, "id" | "durationMs">): Promise<void> {
  const r = await withTenant(tenantId, (tx) => tx.recording.findFirst({ where: { OR: [{ audioEgress: e.id, audioSize: null }, { videoEgress: e.id, videoSize: null }] } }));
  if (!r) return;
  const video = r.videoEgress === e.id, size = (await storedSize(recordingKey(r, video))) ?? 0; // la taille vient du stockage, pas de l'événement
  const done = await withTenant(tenantId, async (tx) => {
    await tx.$queryRaw`SELECT id FROM recordings WHERE id = ${r.id}::uuid FOR UPDATE`;
    const now = await tx.recording.findUnique({ where: { id: r.id } });
    if (!now || (video ? now.videoSize : now.audioSize) !== null) return false;
    const x = await tx.recording.update({ where: { id: r.id }, data: { ...(video ? { videoSize: size } : { audioSize: size }), durationMs: size ? Math.max(now.durationMs ?? 0, e.durationMs) : undefined } });
    if (x.audioSize === null || x.videoSize === null) { if (size) await tx.recording.updateMany({ where: { id: r.id, state: "RECORDING" }, data: { state: "PROCESSING", endedAt: new Date() } }); return false; }
    const ok = x.audioSize > 0 || x.videoSize > 0;
    await tx.recording.update({ where: { id: r.id }, data: { state: ok ? "READY" : "FAILED", endedAt: x.endedAt ?? new Date(), textState: x.transcribe && ok ? (x.audioSize > 0 ? "RUNNING" : "FAILED") : "NONE" } });
    if (ok) await tx.usageEvent.createMany({ data: [{ tenantId, metric: "recording_minutes", quantity: Math.max(1, Math.ceil((x.durationMs ?? 0) / MIN)), providerRef: `rec:${r.id}` }], skipDuplicates: true });
    return ok && x.transcribe && x.audioSize > 0;
  });
  if (done) later("transcript", () => work(tenantId, r.id));
}
const later = (at: string, fn: () => Promise<unknown>) => after(async () => { try { await fn(); } catch (e) { console.error(JSON.stringify({ at, error: (e as Error).name, message: (e as Error).message.slice(0, 120) })); } });
/** Avance la transcription, puis prévient quand le texte est prêt. */
export async function work(tenantId: string, id: string) { if (await advance(tenantId, id)) await tell(tenantId, id, "transcript"); }

const last = new Map<string, number>();
/** Reprend ce qui attend : fin de capture jamais annoncée, transcription en pause. Déclenché par l'activité d'un membre. */
export function resumeLater(tenantId: string) {
  if (!storageConfig() || Date.now() - (last.get(tenantId) ?? 0) < MIN) return;
  if (last.size > 5000) last.clear();
  last.set(tenantId, Date.now());
  later("recordings", () => resume(tenantId));
}
export async function resume(tenantId: string) {
  const now = new Date(), { lost, idle } = await withTenant(tenantId, async (tx) => {
    const lost = await tx.recording.findMany({ where: { state: { in: ["RECORDING", "PROCESSING"] }, checkedAt: { lt: new Date(now.getTime() - 2 * MIN) } }, take: 5 });
    await tx.recording.updateMany({ where: { id: { in: lost.map((r) => r.id) } }, data: { checkedAt: now } });
    return { lost, idle: await tx.recording.findMany({ where: { state: "READY", OR: [{ textState: "RUNNING" }, { minutesState: "RUNNING" }], AND: { OR: [{ leaseUntil: null }, { leaseUntil: { lt: now } }] } }, select: { id: true }, orderBy: { createdAt: "asc" }, take: 1 }) };
  });
  for (const r of lost) for (const id of [r.audioEgress, r.videoEgress]) {
    if (!id) continue;
    if (r.stopBy && r.stopBy < now) await stopCapture(id);
    const e = await lookCapture(id);
    if (e !== "running") await applyCapture(tenantId, e === "gone" ? { id, durationMs: (r.endedAt ?? now).getTime() - r.createdAt.getTime() } : e);
  }
  for (const r of idle) await work(tenantId, r.id);
}

// ── Consultation ────────────────────────────────────────────────────

/** Qui a accès : l'organisateur, les collègues conviés et ceux qui ont participé. Jamais un invité externe ni une personne exclue. */
const visible = (s: AppSession): Prisma.MeetingWhereInput => ({ AND: [{ OR: [{ hostId: s.membershipId }, { invites: { some: { membershipId: s.membershipId } } }, { attendees: { some: { membershipId: s.membershipId, state: "ADMITTED" } } }] }, { NOT: { attendees: { some: { membershipId: s.membershipId, state: { in: ["REMOVED", "DENIED"] } } } } }] });
async function open(tx: Tx, s: AppSession, id: string, host = false) {
  const r = await tx.recording.findFirst({ where: { id, meeting: visible(s) }, include: { meeting: true } });
  if (!r) throw notFound("Enregistrement");
  if (host && !manages(s, r)) throw forbidden("Réservé à l'hôte de la réunion.");
  return r;
}
const manages = (s: AppSession, r: { startedBy: string; meeting: Meeting }) => r.meeting.hostId === s.membershipId || r.startedBy === s.membershipId;
const segments = (r: Recording) => r.segments as unknown as Segment[];

export async function readReport(s: AppSession, meetingId: string): Promise<ReportDto> {
  resumeLater(s.tenantId);
  return withTenant(s.tenantId, async (tx) => {
    const m = await tx.meeting.findFirst({ where: { id: meetingId, ...visible(s) } });
    if (!m) throw notFound("Réunion");
    const [rows, org] = await Promise.all([tx.recording.findMany({ where: { meetingId, NOT: { state: "FAILED", audioEgress: null, videoEgress: null } }, orderBy: { createdAt: "asc" } }), orgOf(tx, s.tenantId)]), host = m.hostId === s.membershipId;
    return {
      id: m.id, title: m.title, startAt: m.startAt.toISOString(), keptDays: org.recordingDays, actions: await meetingActions(tx, s, meetingId, host),
      recordings: rows.map((r): RecordingDto => {
        const mine = manages(s, { ...r, meeting: m }), shown = r.minutesState === "APPROVED" || (mine && r.minutesState === "DRAFT"), total = Number(r.audioSize ?? 0);
        return {
          id: r.id, at: r.createdAt.toISOString(), state: r.state, video: Number(r.videoSize ?? 0) > 0, audio: total > 0, videoFailed: r.video && r.state === "READY" && !Number(r.videoSize), size: Number(r.videoSize || r.audioSize || 0), durationMs: r.durationMs, canManage: mine,
          text: r.textState, progress: r.textState === "RUNNING" && total ? Math.round((Number(r.nextByte) / total) * 100) : null, segments: r.textState === "DONE" ? segments(r) : [],
          minutesState: r.minutesState, minutes: shown ? (r.minutes as unknown as Minutes) : null, aiReady: aiReady(org),
        };
      }),
    };
  });
}
/** Lien de lecture assez long pour une réunion entière ; le téléchargement, lui, démarre dans la minute. */
export async function recordingUrl(s: AppSession, id: string, o: { video: boolean; save: boolean }) {
  const r = await withTenant(s.tenantId, async (tx) => { const r = await open(tx, s, id); if (o.save) await audit(tx, { tenantId: s.tenantId, actorId: s.userId, action: "recording.download", target: r.meetingId }); return r; });
  if (r.state !== "READY" || !Number(o.video ? r.videoSize : r.audioSize)) throw notFound("Enregistrement");
  return downloadUrl(recordingKey(r, o.video), { type: o.video ? "video/mp4" : "audio/mpeg", disposition: o.save ? disposition(cleanName(`${r.meeting.title} ${r.createdAt.toISOString().slice(0, 10)}.${o.video ? "mp4" : "mp3"}`)) : "inline", seconds: o.save ? 60 : 3 * 3600 });
}
export async function transcriptFile(s: AppSession, id: string) {
  const r = await withTenant(s.tenantId, (tx) => open(tx, s, id)), { t, locale } = translator(s.locale);
  if (r.textState !== "DONE") throw notFound("Transcription");
  const when = new Intl.DateTimeFormat(locale, { dateStyle: "full", timeStyle: "short", timeZone: s.timezone }).format(r.createdAt);
  return { name: disposition(cleanName(`${r.meeting.title} ${r.createdAt.toISOString().slice(0, 10)}.txt`)), text: transcriptText([r.meeting.title, when, t("Transcription automatique : elle peut contenir des erreurs.")], segments(r)) };
}

// ── Relecture ───────────────────────────────────────────────────────

/** Relance la transcription ou le compte rendu, ou les demande après coup. */
export async function retryRecording(s: AppSession, id: string) {
  await withTenant(s.tenantId, async (tx) => {
    const r = await open(tx, s, id, true);
    if (!aiReady(await orgOf(tx, s.tenantId))) throw new ApiError(403, "ai_off", "L'intelligence artificielle n'est pas activée pour votre espace.");
    if (r.state !== "READY" || !Number(r.audioSize)) throw new ApiError(409, "state", "Cet enregistrement ne peut pas être transcrit.");
    const data = r.textState === "NONE" || r.textState === "FAILED" ? { textState: "RUNNING" as const } : r.textState === "DONE" && ["FAILED", "REJECTED", "NONE"].includes(r.minutesState) ? { minutesState: "RUNNING" as const, ...(r.minutesState === "FAILED" ? {} : { nextLine: 0, minutes: emptyMinutes() as unknown as Prisma.InputJsonValue }) } : null;
    if (!data) return;
    await tx.recording.update({ where: { id }, data: { ...data, transcribe: true, attempts: 0, leaseUntil: null } });
    await audit(tx, { tenantId: s.tenantId, actorId: s.userId, action: "recording.transcribe", target: r.meetingId });
  });
  later("transcript", () => work(s.tenantId, id));
}
export interface Review { approve: boolean; minutes: Minutes; actions: ActionInput[] }
/** Rien n'est montré aux autres ni confié à personne avant cette décision. */
export async function reviewMinutes(s: AppSession, id: string, p: Review) {
  await withTenant(s.tenantId, async (tx) => {
    const r = await open(tx, s, id, true);
    const { count } = await tx.recording.updateMany({ where: { id, minutesState: "DRAFT" }, data: p.approve ? { minutesState: "APPROVED", minutes: p.minutes as unknown as Prisma.InputJsonValue, approvedBy: s.membershipId, approvedAt: new Date() } : { minutesState: "REJECTED", minutes: emptyMinutes() as unknown as Prisma.InputJsonValue } });
    if (!count) throw new ApiError(409, "state", "Ce compte rendu a déjà été traité.");
    if (p.approve) await createMeetingActions(tx, s, r.meetingId, p.actions);
    await audit(tx, { tenantId: s.tenantId, actorId: s.userId, action: p.approve ? "minutes.approve" : "minutes.reject", target: r.meetingId });
  });
  if (p.approve) later("minutes", () => tell(s.tenantId, id, "minutes", s.membershipId));
}

/** Notification et e-mail à l'organisateur et aux participants de l'espace : un lien, jamais le contenu. */
async function tell(tenantId: string, id: string, what: "transcript" | "minutes", except?: string) {
  const d = await withTenant(tenantId, async (tx) => {
    const r = await tx.recording.findUnique({ where: { id }, include: { meeting: { include: { attendees: { where: { membershipId: { not: null }, state: "ADMITTED" } } } } } });
    if (!r) return null;
    const ids = [r.meeting.hostId, ...r.meeting.attendees.map((a) => a.membershipId!)].filter((x) => x !== except);
    return { r, org: (await orgOf(tx, tenantId)).name, people: await tx.membership.findMany({ where: { id: { in: ids }, status: "ACTIVE" }, include: { user: true } }) };
  });
  if (!d) return;
  const { r, people, org } = d, url = link(tenantId, `/reunions/${r.meetingId}`);
  publish(people.map((p) => memberChannel(tenantId, p.id)), { tenantId, type: "meeting.state_changed", entityId: r.meetingId });
  const news = what === "transcript" ? "Transcription prête" : "Compte rendu disponible";
  await sendPush(people.filter((p) => wantsPush({ level: p.notify, presence: p.presence }, { kind: "MEETING" })).map((p): Send => ({ userId: p.userId, ttl: 86_400, urgent: false, payload: ({ t }) => ({ title: t(news), body: p.notifyPreview ? r.meeting.title : t("Ouvrir Jigi"), url, tag: `rec-${id}` }) })));
  if (emailEnabled()) await Promise.all(people.filter((p) => p.notifyEmail && p.notify !== "NONE" && p.user.emailVerifiedAt && p.user.email).map((p) => {
    const { t } = translator(p.user.locale);
    return deliver({ to: p.user.email!, subject: `${t(news)} : ${r.meeting.title}`, intro: `${org}\n${what === "transcript" ? t`La transcription de la réunion « ${r.meeting.title} » est prête.` : t`Le compte rendu de la réunion « ${r.meeting.title} » a été validé.`}`, button: t("Ouvrir Jigi"), url: appUrl() + url, note: t("Pour ne plus recevoir ces e-mails : Jigi, Paramètres, Notifications.") });
  }));
}

// ── Effacement ──────────────────────────────────────────────────────

/** Efface son, image et transcription. Les objets d'abord : un échec est repris plus tard. */
async function wipe(r: Recording, keepMinutes: boolean) {
  await Promise.all([removeObject(recordingKey(r, false)), removeObject(recordingKey(r, true))]);
  await withTenant(r.tenantId, (tx) => (keepMinutes && r.minutesState === "APPROVED" ? tx.recording.updateMany({ where: { id: r.id }, data: { state: "EXPIRED", audioSize: 0, videoSize: 0, segments: [], textState: "NONE" } }) : tx.recording.deleteMany({ where: { id: r.id } })));
}
const BUSY = { state: { in: ["STARTING", "RECORDING", "PROCESSING"] as ("STARTING" | "RECORDING" | "PROCESSING")[] } };
export async function deleteRecording(s: AppSession, id: string) {
  const r = await withTenant(s.tenantId, async (tx) => {
    const r = await open(tx, s, id, true);
    if (BUSY.state.in.includes(r.state as "STARTING")) throw new ApiError(409, "state", "L'enregistrement n'est pas terminé. Réessayez dans quelques minutes.");
    await audit(tx, { tenantId: s.tenantId, actorId: s.userId, action: "recording.delete", target: r.meetingId });
    return r;
  });
  await wipe(r, false);
}
export async function expireRecordings(tenantId: string) {
  const rows = await withTenant(tenantId, async (tx) => {
    const o = await orgOf(tx, tenantId), before = (days: number) => ({ createdAt: { lt: new Date(Date.now() - days * 86_400_000) } });
    const old = o.retentionDays ? await tx.recording.findMany({ where: { NOT: BUSY, ...before(o.retentionDays) }, take: 20 }) : [];
    return [...old.map((r) => ({ r, keep: false })), ...(await tx.recording.findMany({ where: { state: { in: ["READY", "FAILED"] }, id: { notIn: old.map((r) => r.id) }, ...before(o.recordingDays) }, take: 20 })).map((r) => ({ r, keep: true }))];
  });
  for (const { r, keep } of rows) await wipe(r, keep);
}
/** Avant de supprimer un espace : aucun fichier ne doit rester, ni arriver ensuite. */
export async function wipeAll(tenantId: string) {
  const rows = await withTenant(tenantId, (tx) => tx.recording.findMany());
  if (rows.some((r) => BUSY.state.in.includes(r.state as "STARTING"))) throw new ApiError(409, "recording", "Un enregistrement de réunion est en cours ou se termine. Réessayez dans quelques minutes.");
  for (const r of rows) await wipe(r, false);
}

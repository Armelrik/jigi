import "server-only";
import { randomUUID } from "node:crypto";
import { summaryPrompt, SUMMARY_SCHEMA, readSummary, summaryInput, type SummaryDto } from "@/domain/daily-summary";
import { PLANS } from "@/domain/plans";
import { canAnswer, localDay, weekday, zonedInstant } from "@/domain/daily";
import type { ActionDto, DailyDto, DailyRunDto } from "@/lib/types";
import type { Conversation, Daily, Prisma } from "@/generated/prisma/client";
import { aiConfig, askJson } from "./ai";
import { audit } from "./audit";
import { access, canManageConversation, sendMessage } from "./chat";
import { withTenant, type Tx } from "./db";
import { attachVoices, fileDto } from "./files";
import { ApiError, forbidden, notFound } from "./http";
import { translator } from "./i18n";
import { listPeople } from "./people";
import type { AppSession } from "./session";

/** Responsable du Daily : créateur du canal, administrateur, ou responsable membre du canal. */
const manages = (s: AppSession, c: Conversation) => canManageConversation(s, c) || (c.kind === "CHANNEL" && s.role === "MANAGER");
const date = (day: string) => new Date(`${day}T00:00:00Z`), iso = (d: Date) => d.toISOString().slice(0, 10);

/** Un Daily n'est visible que des membres du canal, même si le canal est public. */
async function open(tx: Tx, s: AppSession, id: string) {
  const d = await tx.daily.findUnique({ where: { id } });
  if (!d) throw notFound("Daily");
  const { conv, member } = await access(tx, s, d.conversationId).catch(() => { throw notFound("Daily"); });
  if (!member) throw notFound("Daily");
  return { d, conv, manager: manages(s, conv) };
}
const today = (d: Pick<Daily, "timezone" | "days" | "active">, now = new Date()) => { const day = localDay(now, d.timezone); return { day, planned: d.active && d.days.includes(weekday(day)) }; };

export async function listDailies(tx: Tx, s: AppSession): Promise<DailyDto[]> {
  const rows = await tx.daily.findMany({ where: { conversation: { members: { some: { membershipId: s.membershipId } } } }, include: { conversation: { include: { _count: { select: { members: { where: { membership: { status: "ACTIVE" } } } } } } } }, orderBy: { createdAt: "asc" } });
  return Promise.all(rows.map(async (d) => {
    const { day, planned } = today(d), run = await tx.dailyRun.findUnique({ where: { dailyId_day: { dailyId: d.id, day: date(day) } }, include: { responses: { select: { membershipId: true } } } });
    return {
      id: d.id, conversationId: d.conversationId, channel: d.conversation.name ?? "", days: d.days, dueTime: d.dueTime, timezone: d.timezone, questions: d.questions, active: d.active, canManage: manages(s, d.conversation),
      today: planned ? { dueAt: (run?.dueAt ?? zonedInstant(day, d.dueTime, d.timezone)).toISOString(), answered: run?.responses.length ?? 0, members: d.conversation._count.members, mine: !!run?.responses.some((r) => r.membershipId === s.membershipId) } : null,
    };
  }));
}

export interface DailyInput { days: number[]; dueTime: string; timezone: string; questions: string[]; active?: boolean }
export async function createDaily(tx: Tx, s: AppSession, conversationId: string, p: DailyInput) {
  const { conv, member } = await access(tx, s, conversationId);
  if (!member || !manages(s, conv)) throw forbidden("Seul un responsable de ce canal peut y créer un Daily.");
  if (await tx.daily.findFirst({ where: { conversationId } })) throw new ApiError(409, "exists", "Ce canal a déjà un Daily.");
  const d = await tx.daily.create({ data: { ...p, tenantId: s.tenantId, conversationId, createdBy: s.membershipId } });
  await audit(tx, { tenantId: s.tenantId, actorId: s.userId, action: "daily.create", target: d.id });
  return { id: d.id };
}
export async function updateDaily(tx: Tx, s: AppSession, id: string, p: Partial<DailyInput>) {
  if (!(await open(tx, s, id)).manager) throw forbidden();
  await tx.daily.update({ where: { id }, data: p });
  await audit(tx, { tenantId: s.tenantId, actorId: s.userId, action: "daily.update", target: id });
}

export async function readRun(tx: Tx, s: AppSession, id: string, asked?: string): Promise<DailyRunDto> {
  const { d, conv, manager } = await open(tx, s, id), now = today(d), day = asked ?? now.day;
  const [run, history, members, actions] = await Promise.all([
    tx.dailyRun.findUnique({ where: { dailyId_day: { dailyId: id, day: date(day) } }, include: { responses: { include: { membership: { include: { user: true } } }, orderBy: { updatedAt: "asc" } } } }),
    tx.dailyRun.findMany({ where: { dailyId: id }, orderBy: { day: "desc" }, take: 30, select: { day: true } }),
    tx.conversationMember.findMany({ where: { conversationId: conv.id, membership: { status: "ACTIVE" } }, include: { membership: { include: { user: true } } } }),
    tx.action.findMany({ where: { dailyId: id, OR: [{ status: { not: "DONE" } }, { doneAt: { gte: new Date(Date.now() - 14 * 86_400_000) } }] }, include: actionInclude, orderBy: [{ status: "asc" }, { dueOn: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }] }),
  ]);
  const files = run ? await tx.file.findMany({ where: { dailyRunId: run.id, state: "READY" } }) : [];
  const voices = (who: string) => (run?.questions ?? []).map((_, i) => { const f = files.find((x) => x.uploaderId === who && x.position === i); return f ? fileDto(f) : null; });
  const isToday = day === now.day, dueAt = run?.dueAt ?? zonedInstant(day, d.dueTime, d.timezone), mine = run?.responses.find((r) => r.membershipId === s.membershipId), answered = new Set(run?.responses.map((r) => r.membershipId));
  return {
    id, channel: conv.name ?? "", conversationId: conv.id, day, isToday, planned: !!run || (isToday && now.planned), dueAt: dueAt.toISOString(), canManage: manager,
    canAnswer: (!!run || now.planned) && d.active && canAnswer({ isToday, dueAt, answered: !!mine }), questions: run?.questions ?? d.questions, mine: mine ? { absent: mine.absent, answers: mine.answers, voices: voices(s.membershipId) } : null,
    responses: (run?.responses ?? []).map((r) => ({ memberId: r.membershipId, name: r.membership.user.displayName, absent: r.absent, answers: r.answers, voices: voices(r.membershipId), at: r.updatedAt.toISOString() })),
    // Une personne arrivée depuis n'était pas attendue ce jour-là.
    missing: members.filter((m) => !answered.has(m.membershipId) && (isToday || m.joinedAt < dueAt)).map((m) => m.membership.user.displayName),
    members: members.map((m) => ({ id: m.membershipId, name: m.membership.user.displayName })), history: history.map((h) => iso(h.day)), actions: actions.map((a) => actionDto(a, s, manager)),
  };
}

export async function answer(tx: Tx, s: AppSession, id: string, p: { absent: boolean; answers: string[]; voices?: (string | null)[] }) {
  const { d } = await open(tx, s, id), { day, planned } = today(d), key = { dailyId_day: { dailyId: id, day: date(day) } };
  if (!planned) throw new ApiError(409, "closed", "Pas de Daily prévu aujourd'hui.");
  await tx.dailyRun.createMany({ data: [{ id: randomUUID(), tenantId: s.tenantId, dailyId: id, day: date(day), dueAt: zonedInstant(day, d.dueTime, d.timezone), questions: d.questions }], skipDuplicates: true });
  const run = await tx.dailyRun.findUniqueOrThrow({ where: key }), who = { runId_membershipId: { runId: run.id, membershipId: s.membershipId } };
  const before = await tx.dailyResponse.findUnique({ where: who });
  if (!canAnswer({ isToday: true, dueAt: run.dueAt, answered: !!before })) throw new ApiError(409, "closed", "Le Daily est clos : votre réponse ne peut plus être modifiée.");
  // Une application plus ancienne n'envoie pas « voices » : ses réponses vocales précédentes sont gardées.
  const spoken = p.voices ? p.voices.some(Boolean) : (await tx.file.count({ where: { dailyRunId: run.id, uploaderId: s.membershipId } })) > 0;
  if (p.voices && !p.absent && p.voices.length !== run.questions.length) throw new ApiError(422, "invalid", "Les questions ont changé. Rechargez la page.");
  if (!p.absent && (p.answers.length !== run.questions.length || (!p.answers.some(Boolean) && !spoken))) throw new ApiError(422, "invalid", p.answers.length === run.questions.length ? "Répondez à au moins une question." : "Les questions ont changé. Rechargez la page.");
  const data = { absent: p.absent, answers: p.absent ? [] : p.answers, updatedAt: new Date() };
  await tx.dailyResponse.upsert({ where: who, create: { ...data, tenantId: s.tenantId, runId: run.id, membershipId: s.membershipId }, update: data });
  if (p.absent || p.voices) await attachVoices(tx, s, d.conversationId, run.id, p.absent ? [] : p.voices!);
}
/** Le responsable relit et corrige le récapitulatif, puis le publie dans le canal. */
export async function publishRecap(tx: Tx, s: AppSession, id: string, p: { clientId: string; text: string; jobId?: string }) {
  const { d, manager } = await open(tx, s, id);
  if (!manager) throw forbidden();
  await sendMessage(tx, s, d.conversationId, { clientId: p.clientId, body: p.text });
  if (p.jobId) await tx.aiJob.updateMany({ where: { id: p.jobId, sourceId: id, state: "DONE" }, data: { state: "APPROVED" } });
}

// ── Actions ─────────────────────────────────────────────────────────

const actionInclude = { assignee: { include: { user: { select: { displayName: true } } } }, daily: { include: { conversation: { select: { name: true } } } }, meeting: { select: { title: true } } } satisfies Prisma.ActionInclude;
export const meetingActions = async (tx: Tx, s: AppSession, meetingId: string, manager: boolean) => (await tx.action.findMany({ where: { meetingId }, include: actionInclude, orderBy: { createdAt: "asc" } })).map((a) => actionDto(a, s, manager));
const actionDto = (a: Prisma.ActionGetPayload<{ include: typeof actionInclude }>, s: AppSession, manager: boolean): ActionDto => ({ id: a.id, dailyId: a.dailyId, meetingId: a.meetingId, channel: a.daily ? `#${a.daily.conversation.name ?? ""}` : a.meeting?.title ?? "", title: a.title, assigneeId: a.assigneeId, assignee: a.assignee.user.displayName, dueOn: a.dueOn ? iso(a.dueOn) : null, status: a.status, canManage: manager, canUpdate: manager || a.assigneeId === s.membershipId });
export async function myActions(tx: Tx, s: AppSession) {
  const rows = await tx.action.findMany({ where: { assigneeId: s.membershipId, status: { not: "DONE" }, OR: [{ meetingId: { not: null } }, { daily: { conversation: { members: { some: { membershipId: s.membershipId } } } } }] }, include: actionInclude, orderBy: [{ dueOn: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }], take: 50 });
  return rows.map((a) => actionDto(a, s, false));
}
export interface ActionInput { title: string; assigneeId: string; dueOn?: string | null }
async function assignable(tx: Tx, conversationId: string, membershipId: string) {
  if (!(await tx.conversationMember.findFirst({ where: { conversationId, membershipId, membership: { status: "ACTIVE" } } }))) throw new ApiError(422, "assignee", "Choisissez un membre du canal.");
}
async function colleague(tx: Tx, id: string) { if (!(await tx.membership.findFirst({ where: { id, status: "ACTIVE" } }))) throw new ApiError(422, "assignee", "Choisissez un membre de l'espace."); }
/** Actions retenues par l'organisateur en validant le compte rendu. */
export async function createMeetingActions(tx: Tx, s: AppSession, meetingId: string, list: ActionInput[]) {
  for (const p of list) {
    await colleague(tx, p.assigneeId);
    const a = await tx.action.create({ data: { tenantId: s.tenantId, meetingId, title: p.title, assigneeId: p.assigneeId, dueOn: p.dueOn ? date(p.dueOn) : null, createdBy: s.membershipId } });
    await audit(tx, { tenantId: s.tenantId, actorId: s.userId, action: "action.assign", target: a.id, detail: { to: p.assigneeId } });
  }
}
export async function createAction(tx: Tx, s: AppSession, dailyId: string, p: ActionInput) {
  const { d, manager } = await open(tx, s, dailyId);
  if (!manager) throw forbidden("Seul un responsable du Daily peut confier une action.");
  await assignable(tx, d.conversationId, p.assigneeId);
  const a = await tx.action.create({ data: { tenantId: s.tenantId, dailyId, title: p.title, assigneeId: p.assigneeId, dueOn: p.dueOn ? date(p.dueOn) : null, createdBy: s.membershipId } });
  await audit(tx, { tenantId: s.tenantId, actorId: s.userId, action: "action.assign", target: a.id, detail: { to: p.assigneeId } });
  return { id: a.id };
}
/** Action d'un Daily : son responsable. Action d'une réunion : son organisateur, ou la personne qui l'a confiée. */
async function actionScope(tx: Tx, s: AppSession, a: { dailyId: string | null; meetingId: string | null; createdBy: string; assigneeId: string }) {
  if (a.dailyId) { const { d, manager } = await open(tx, s, a.dailyId).catch(() => { throw notFound("Action"); }); return { conversationId: d.conversationId, manager }; }
  const m = await tx.meeting.findUniqueOrThrow({ where: { id: a.meetingId! } }), manager = m.hostId === s.membershipId || a.createdBy === s.membershipId;
  if (!manager && a.assigneeId !== s.membershipId) throw notFound("Action");
  return { conversationId: null, manager };
}
export async function updateAction(tx: Tx, s: AppSession, id: string, p: Partial<ActionInput> & { status?: "TODO" | "DOING" | "DONE" }) {
  const a = await tx.action.findUnique({ where: { id } });
  if (!a) throw notFound("Action");
  const { conversationId, manager } = await actionScope(tx, s, a);
  // La personne chargée de l'action en change l'état, rien d'autre.
  if (!manager && (a.assigneeId !== s.membershipId || p.title !== undefined || p.assigneeId !== undefined || p.dueOn !== undefined)) throw forbidden();
  if (p.assigneeId && p.assigneeId !== a.assigneeId) { if (conversationId) await assignable(tx, conversationId, p.assigneeId); else await colleague(tx, p.assigneeId); await audit(tx, { tenantId: s.tenantId, actorId: s.userId, action: "action.assign", target: id, detail: { from: a.assigneeId, to: p.assigneeId } }); }
  await tx.action.update({ where: { id }, data: { title: p.title, assigneeId: p.assigneeId, dueOn: p.dueOn === undefined ? undefined : p.dueOn ? date(p.dueOn) : null, status: p.status, doneAt: p.status === undefined ? undefined : p.status === "DONE" ? new Date() : null } });
}
export async function deleteAction(tx: Tx, s: AppSession, id: string) {
  const a = await tx.action.findUnique({ where: { id } });
  if (!a) throw notFound("Action");
  if (!(await actionScope(tx, s, a)).manager) throw forbidden();
  await tx.action.delete({ where: { id } });
  await audit(tx, { tenantId: s.tenantId, actorId: s.userId, action: "action.delete", target: id });
}

// ── Synthèse par IA ─────────────────────────────────────────────────

const PROMPT_VERSION = 2, DAILY_LIMIT = 40;
/** Proposition à relire : rien n'est publié ni confié sans le responsable. Réservée aux espaces qui l'ont activée. */
export async function summarize(s: AppSession, id: string, day: string): Promise<SummaryDto> {
  const c = aiConfig(), { run, jobId, names } = await withTenant(s.tenantId, async (tx) => {
    const run = await readRun(tx, s, id, day), org = await tx.organization.findUniqueOrThrow({ where: { id: s.tenantId } });
    if (!run.canManage) throw forbidden();
    if (!c || !org.aiEnabled || !PLANS[org.plan].ai) throw new ApiError(403, "ai_off", "La synthèse par IA n'est pas activée pour votre espace.");
    if (!run.responses.some((r) => r.answers.some(Boolean))) throw new ApiError(409, "empty", "Aucune réponse écrite à résumer.");
    if ((await tx.aiJob.count({ where: { createdAt: { gte: new Date(Date.now() - 86_400_000) } } })) >= DAILY_LIMIT) throw new ApiError(429, "ai_limit", "Limite quotidienne de synthèses atteinte. Le récapitulatif manuel reste disponible.");
    const job = await tx.aiJob.create({ data: { tenantId: s.tenantId, kind: "daily_summary", sourceId: id, model: c.model, promptVersion: PROMPT_VERSION, requestedBy: s.membershipId } });
    return { run, jobId: job.id, names: (await listPeople(tx, "MEMBER")).map((p) => p.name) };
  });
  const tr = translator(s.locale);
  const save = (data: Prisma.AiJobUpdateInput) => withTenant(s.tenantId, (tx) => tx.aiJob.update({ where: { id: jobId }, data }));
  try {
    const r = await askJson({ system: summaryPrompt(tr.lang), user: summaryInput(run.questions, run.responses, names), name: "daily", schema: SUMMARY_SCHEMA, maxTokens: 4000 });
    const out = readSummary(r.json, tr.t`Daily du ${new Date(`${day}T12:00:00Z`).toLocaleDateString(tr.locale, { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" })}`, run.responses.map((x) => x.name), run.missing, run.responses.filter((x) => x.absent).map((x) => x.name), tr.t);
    if (!out) throw new Error("Réponse inutilisable");
    // L'audio n'est ni transcrit ni transmis : le responsable doit savoir ce que la synthèse ignore.
    const spoken = run.responses.filter((x) => x.voices.some(Boolean)).map((x) => x.name);
    if (spoken.length) out.text += `\n\n${tr.t("Réponses vocales à écouter, non résumées :")} ${spoken.join(", ")}`;
    await save({ state: "DONE", tokensIn: r.tokensIn, tokensOut: r.tokensOut });
    return { jobId, ...out };
  } catch (e) {
    console.error(JSON.stringify({ at: "ai", job: jobId, error: (e as Error).message.slice(0, 80) }));
    await save({ state: "FAILED" });
    throw new ApiError(503, "ai_failed", "La synthèse n'a pas abouti. Réessayez, ou partez du récapitulatif.");
  }
}

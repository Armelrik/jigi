import "server-only";
import { after } from "next/server";
import { localDay, weekday, zonedInstant } from "@/domain/daily";
import { wantsPush } from "@/domain/notify";
import { withTenant } from "./db";
import { link, pushEnabled, sendPush, type Send } from "./push";

const MIN = 60_000, last = new Map<string, number>();
/**
 * Rappels de réunion (10 min avant) et de Daily (30 min avant l'échéance). Sans planificateur : l'activité d'un membre
 * de l'organisation les déclenche, au plus une fois par minute et par serveur. La base garantit l'envoi unique.
 */
export function remindLater(tenantId: string) {
  if (!pushEnabled() || Date.now() - (last.get(tenantId) ?? 0) < MIN) return;
  if (last.size > 5000) last.clear();
  last.set(tenantId, Date.now());
  after(async () => { try { await sendPush(await due(tenantId)); } catch (e) { console.error(JSON.stringify({ at: "reminders", error: (e as Error).name })); } });
}

async function due(tenantId: string): Promise<Send[]> {
  const now = new Date();
  return withTenant(tenantId, async (tx) => {
    const out: Send[] = [], ok = (m: { status: string; notify: "ALL" | "DIRECT" | "NONE"; presence: "AUTO" | "BUSY" | "DND" }) => m.status === "ACTIVE" && wantsPush({ level: m.notify, presence: m.presence }, { kind: "MEETING" });
    const soon = await tx.meeting.findMany({ where: { kind: "SCHEDULED", state: "SCHEDULED", remindedAt: null, startAt: { gt: now, lte: new Date(now.getTime() + 10 * MIN) } }, include: { invites: { where: { response: { not: "DECLINED" } }, include: { membership: true } } } });
    for (const m of soon) {
      if (!(await tx.meeting.updateMany({ where: { id: m.id, remindedAt: null }, data: { remindedAt: now } })).count) continue;
      if (m.startAt.getTime() - m.createdAt.getTime() < 15 * MIN) continue; // l'invitation vient de partir
      const host = await tx.membership.findUnique({ where: { id: m.hostId } }), left = Math.max(1, Math.round((m.startAt.getTime() - now.getTime()) / MIN));
      for (const p of [...(host ? [host] : []), ...m.invites.map((i) => i.membership)]) if (ok(p)) out.push({ userId: p.userId, ttl: left * 60, urgent: true, payload: ({ t }) => ({ title: t`Réunion dans ${left} min`, body: p.notifyPreview ? m.title : t("Touchez pour rejoindre"), url: link(tenantId, `/r/${m.code}`), tag: `rappel-${m.id}` }) });
    }
    for (const d of await tx.daily.findMany({ where: { active: true }, include: { conversation: { include: { members: { include: { membership: true } } } } } })) {
      const day = localDay(now, d.timezone), dueAt = zonedInstant(day, d.dueTime, d.timezone), wait = dueAt.getTime() - now.getTime(), date = new Date(`${day}T00:00:00Z`);
      if (!d.days.includes(weekday(day)) || wait <= 0 || wait > 30 * MIN) continue;
      if (!(await tx.daily.updateMany({ where: { id: d.id, OR: [{ remindedOn: null }, { remindedOn: { lt: date } }] }, data: { remindedOn: date } })).count) continue;
      const done = new Set((await tx.dailyResponse.findMany({ where: { run: { dailyId: d.id, day: date } }, select: { membershipId: true } })).map((r) => r.membershipId));
      for (const { membership: p } of d.conversation.members) if (!done.has(p.id) && ok(p)) out.push({ userId: p.userId, ttl: Math.round(wait / 1000), urgent: false, payload: ({ t, locale }) => ({ title: `Daily · #${d.conversation.name}`, body: t`À remplir avant ${new Intl.DateTimeFormat(locale, { timeStyle: "short", timeZone: d.timezone }).format(dueAt)}`, url: link(tenantId, "/daily"), tag: `daily-${d.id}` }) });
    }
    return out;
  });
}

import { z } from "zod";
import { can } from "@/domain/roles";
import { PLANS, memberLimit, quotaLevel } from "@/domain/plans";
import { Name } from "@/lib/schemas";
import { aiConfig } from "@/server/ai";
import { invoicesOf } from "@/server/billing";
import { deleteOrganization } from "@/server/deletion";
import { audit } from "@/server/audit";
import { withTenant } from "@/server/db";
import { storageUsed } from "@/server/files";
import { authed, forbidden } from "@/server/http";
import { mediaEnabled } from "@/server/media";
import { monthlyMinutes } from "@/server/meetings";
import { recordedMinutes } from "@/server/recordings";
import { storageConfig } from "@/server/storage";

export const GET = authed(async ({ s }) => withTenant(s.tenantId, async (tx) => {
  const p = PLANS[s.plan];
  const showUsage = can(s.role, "usage.read");
  const members = await tx.membership.count({ where: { status: "ACTIVE" } });
  const minutes = showUsage ? await monthlyMinutes(tx) : 0;
  const storage = showUsage ? await storageUsed(tx) : 0;
  const taped = showUsage && p.recording !== 0 ? await recordedMinutes(tx) : null;
  const logs = can(s.role, "audit.read") ? await tx.auditLog.findMany({ orderBy: { createdAt: "desc" }, take: 50 }) : [];
  const users = new Map((await tx.membership.findMany({ where: { userId: { in: logs.flatMap((l) => (l.actorId ? [l.actorId] : [])) } }, include: { user: true } })).map((m) => [m.userId, m.user.displayName]));
  const org = await tx.organization.findUniqueOrThrow({ where: { id: s.tenantId } });
  return {
    offer: s.plan === "FREE" && !org.kudiTenantId, invoices: can(s.role, "org.manage") ? await invoicesOf(tx, s.tenantId) : [],
    name: s.tenantName, timezone: s.timezone, plan: p.name, room: p.room, maxDuration: p.maxDuration, members: { used: members, limit: memberLimit(s.plan, s.memberLimit) },
    minutes: showUsage ? { used: minutes, limit: p.minutes, level: quotaLevel(minutes, p.minutes) } : null,
    storage: showUsage ? { used: storage, limit: p.storage, level: quotaLevel(storage, p.storage) } : null,
    retentionDays: org.retentionDays,
    recording: { available: p.recording !== 0 && !!storageConfig() && mediaEnabled(), enabled: org.recordingEnabled, days: org.recordingDays, usage: taped === null ? null : { used: taped, limit: p.recording, level: quotaLevel(taped, p.recording) } },
    ai: { available: !!aiConfig() && p.ai, enabled: org.aiEnabled },
    audit: logs.map((l) => ({ id: l.id, action: l.action, who: l.action === "organization.plan" ? "Jigi" : l.actorId ? users.get(l.actorId) ?? "Ancien membre" : l.action === "member.kudi_suspend" ? "Kudi" : "Invité", at: l.createdAt.toISOString(), result: l.result })),
  };
}));
export const PATCH = authed(async ({ s, read }) => {
  if (!can(s.role, "org.manage")) throw forbidden();
  const b = await read(z.object({ name: Name("le nom de l'entreprise").optional(), timezone: z.string().refine((t) => { try { new Intl.DateTimeFormat("fr", { timeZone: t }); return true; } catch { return false; } }, "Fuseau horaire inconnu.").optional(), aiEnabled: z.boolean().optional(), recordingEnabled: z.boolean().optional(), recordingDays: z.enum(["7", "30", "90", "365"]).transform(Number).optional(), retentionDays: z.enum(["0", "90", "365", "730", "1825"]).transform((d) => Number(d) || null).optional() }));
  await withTenant(s.tenantId, async (tx) => {
    const before = await tx.organization.findUniqueOrThrow({ where: { id: s.tenantId } });
    if (b.retentionDays !== undefined && b.retentionDays !== before.retentionDays) await audit(tx, { tenantId: s.tenantId, actorId: s.userId, action: "organization.retention", detail: { from: before.retentionDays, to: b.retentionDays } });
    await tx.organization.update({ where: { id: s.tenantId }, data: b });
    await audit(tx, { tenantId: s.tenantId, actorId: s.userId, action: b.recordingEnabled !== undefined ? (b.recordingEnabled ? "recording.enable" : "recording.disable") : b.aiEnabled === undefined ? "organization.update" : b.aiEnabled ? "ai.enable" : "ai.disable" });
  });
});
export const maxDuration = 60;
export const DELETE = authed(async ({ s, read }) => { const b = await read(z.object({ name: z.string().max(200), password: z.string().max(200).optional() })); await deleteOrganization(s, b.name, b.password); });

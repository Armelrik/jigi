import "server-only";
import { z } from "zod";
import { planFromKudi } from "@/domain/plans";
import type { Role } from "@/domain/roles";
import { audit } from "./audit";
import { unseal } from "./crypto";
import { db, withLookup, withTenant } from "./db";
import { kudiConfig } from "./env";
import { addMember, createOrganization } from "./org";
import { pageLang } from "./i18n";
import { evictMember } from "./meetings";
import { openSession } from "./session";

/**
 * Entrée depuis Kudi. Jigi envoie la personne chez Kudi avec un `state` aléatoire ; Kudi vérifie sa session et renvoie
 * un laissez-passer chiffré (60 secondes, usage unique, lié à ce `state`). Kudi reste maître des identités, Jigi de ses données.
 */
const Pass = z.object({
  v: z.literal(1), jti: z.string().min(16), state: z.string().min(16), exp: z.number(),
  tenant: z.object({ id: z.uuid(), name: z.string().min(1) }),
  user: z.object({ id: z.uuid(), email: z.string().toLowerCase().pipe(z.email()), name: z.string().min(1), admin: z.boolean() }),
  plan: z.string().nullable(), option: z.boolean(), maxUsers: z.number().int().nullable(),
});
export type KudiPass = z.infer<typeof Pass>;
export const STATE_COOKIE = "jigi_kudi_state";
export const PENDING_COOKIE = "jigi_kudi_pending";

export function readPass(raw: string): KudiPass | null {
  const c = kudiConfig();
  const p = c && Pass.safeParse(unseal(raw, c.secret));
  return p && p.success ? p.data : null;
}
/** Brûle le laissez-passer : faux s'il a déjà servi. */
export const burn = async (jti: string) => (await db().externalReceipt.createMany({ data: [{ provider: "kudi", eventId: jti }], skipDuplicates: true })).count === 1;

export type Entry = { ok: true } | { ok: false; reason: "login" | "revoked" | "not_activated" | "limit"; canActivate?: boolean };

export async function enterFromKudi(p: KudiPass, currentUserId: string | null, activate = false): Promise<Entry> {
  const org = await withLookup(p.tenant.id, (tx) => tx.organization.findFirst({ where: { kudiTenantId: p.tenant.id }, select: { id: true } }));
  if (!org && !(activate && p.user.admin)) return { ok: false, reason: "not_activated", canActivate: p.user.admin };

  const known = await db().externalIdentity.findUnique({ where: { issuer_subject: { issuer: "kudi", subject: p.user.id } } });
  let userId = known?.userId;
  if (!userId) {
    const same = await db().user.findUnique({ where: { email: p.user.email } });
    // Même adresse ne veut pas dire même personne : le compte Jigi existant doit d'abord être ouvert.
    if (same && same.id !== currentUserId) return { ok: false, reason: "login" };
    const user = same ?? (await db().user.create({ data: { email: p.user.email, displayName: p.user.name, locale: await pageLang(), emailVerifiedAt: new Date() } }));
    await db().externalIdentity.create({ data: { userId: user.id, issuer: "kudi", subject: p.user.id } });
    userId = user.id;
  }
  const plan = planFromKudi(p.plan, p.option);
  if (!org) {
    const { tenantId } = await db().$transaction((tx) => createOrganization(tx, { name: p.tenant.name, ownerId: userId, plan, kudiTenantId: p.tenant.id, memberLimit: p.maxUsers }));
    await openSession(userId, tenantId);
    return { ok: true };
  }
  let keep: Role | null = null;
  const r = await withTenant(org.id, async (tx): Promise<Entry> => {
    await tx.organization.update({ where: { id: org.id }, data: { plan, memberLimit: p.maxUsers } });
    const m = await tx.membership.findUnique({ where: { tenantId_userId: { tenantId: org.id, userId } } });
    // Un membre retiré dans Jigi ne revient pas par Kudi : un administrateur Jigi doit le réinviter.
    // Coupé depuis Kudi puis rétabli : il revient, sauf avec un laissez-passer émis avant la coupure.
    if (m?.status === "REVOKED" && (!m.kudiSuspendedAt || (p.exp - 60) * 1000 < m.kudiSuspendedAt.getTime())) return { ok: false, reason: "revoked" };
    if (m?.status === "REVOKED" && m.role !== "OWNER") keep = m.role;
    return { ok: true };
  });
  if (!r.ok) return r;
  try {
    await withTenant(org.id, async (tx) => {
      const m = await addMember(tx, org.id, userId, keep ?? (p.user.admin ? "ADMIN" : "MEMBER"), true);
      // Propriétaire parti : le premier administrateur Kudi qui entre reprend l'espace.
      if (p.user.admin && !(await tx.membership.count({ where: { role: "OWNER", status: "ACTIVE" } }))) {
        await tx.membership.update({ where: { id: m.id }, data: { role: "OWNER" } });
        await audit(tx, { tenantId: org.id, actorId: userId, action: "member.owner_takeover", target: m.id });
      }
    });
  }
  catch (e) { if ((e as { code?: string }).code === "member_limit") return { ok: false, reason: "limit" }; throw e; }
  await openSession(userId, org.id);
  return { ok: true };
}

/** Ordre de suspension envoyé par Kudi : chiffré avec le secret partagé, valable 5 minutes. */
const Suspension = z.object({ v: z.literal(1), kind: z.literal("suspend"), jti: z.string().min(16), exp: z.number(), retry: z.boolean(), spaces: z.array(z.object({ tenantId: z.uuid(), userIds: z.array(z.uuid()).max(500) })).max(500) });

/** Coupe l'accès des personnes désactivées dans Kudi. Sans effet sur les inconnus et les accès déjà coupés. */
export async function suspendFromKudi(raw: string): Promise<{ suspended: number } | null> {
  const c = kudiConfig(), s = c && Suspension.safeParse(unseal(raw, c.secret));
  if (!s?.success || s.data.exp * 1000 < Date.now() || !(await burn(s.data.jti))) return null;
  let suspended = 0;
  for (const space of s.data.spaces) {
    const org = await withLookup(space.tenantId, (tx) => tx.organization.findFirst({ where: { kudiTenantId: space.tenantId }, select: { id: true } }));
    if (!org) continue;
    const known = await db().externalIdentity.findMany({ where: { issuer: "kudi", subject: { in: space.userIds } }, select: { userId: true } });
    const gone = await withTenant(org.id, async (tx) => {
      const rows = await tx.membership.findMany({ where: { userId: { in: known.map((k) => k.userId) }, status: "ACTIVE", ...(s.data.retry ? { kudiDetached: false } : {}) }, select: { id: true } });
      const ids = rows.map((r) => r.id);
      await tx.membership.updateMany({ where: { id: { in: ids } }, data: { status: "REVOKED", kudiSuspendedAt: new Date(), kudiDetached: false } });
      await tx.teamMember.deleteMany({ where: { membershipId: { in: ids } } });
      await tx.conversationMember.deleteMany({ where: { membershipId: { in: ids }, conversation: { kind: "CHANNEL" } } });
      for (const id of ids) await audit(tx, { tenantId: org.id, actorId: null, action: "member.kudi_suspend", target: id });
      return ids;
    });
    for (const id of gone) await evictMember(org.id, id);
    suspended += gone.length;
  }
  return { suspended };
}

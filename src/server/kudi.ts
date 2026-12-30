import "server-only";
import { leaveEverything } from "./groups";
import { z } from "zod";
import { planFromKudi } from "@/domain/plans";
import type { Role } from "@/domain/roles";
import { audit } from "./audit";
import { unseal } from "./crypto";
import { db, withLookup, withTenant, withUser } from "./db";
import { kudiConfig } from "./env";
import { addMember, createOrganization } from "./org";
import { pageLang } from "./i18n";
import { evictMember } from "./meetings";
import { listConversations } from "./chat";
import { currentSession, openSession, type AppSession } from "./session";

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
/** Page du volet demandée par Kudi, gardée le temps de la connexion. */
export const VOLET_COOKIE = "jigi_kudi_volet";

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
    await tx.organization.updateMany({ where: { id: org.id, planGranted: false }, data: { plan, memberLimit: p.maxUsers } });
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

/** Espaces Jigi déjà ouverts par cette personne et pas encore reliés : seul le propriétaire peut les relier. */
export async function linkable(userId: string) {
  const mine = await withUser(userId, (tx) => tx.membership.findMany({ where: { userId, status: "ACTIVE", role: "OWNER" }, select: { tenantId: true } }));
  return withUser(userId, (tx) => tx.organization.findMany({ where: { id: { in: mine.map((m) => m.tenantId) }, kudiTenantId: null }, select: { id: true, name: true }, orderBy: { name: "asc" } }));
}
/** Relie un espace existant à l'organisation Kudi, avec ses messages et ses membres. `ok: false` : déjà relié ailleurs, ou pas propriétaire. */
export async function linkFromKudi(p: KudiPass, userId: string, orgId: string): Promise<boolean> {
  if (!p.user.admin || !(await linkable(userId)).some((o) => o.id === orgId)) return false;
  if (await withLookup(p.tenant.id, (tx) => tx.organization.findFirst({ where: { kudiTenantId: p.tenant.id }, select: { id: true } }))) return false;
  const known = await db().externalIdentity.findUnique({ where: { issuer_subject: { issuer: "kudi", subject: p.user.id } } });
  if (known && known.userId !== userId) return false;
  await withTenant(orgId, async (tx) => {
    if (!known) await tx.externalIdentity.create({ data: { userId, issuer: "kudi", subject: p.user.id } });
    if (!(await tx.organization.updateMany({ where: { id: orgId, kudiTenantId: null }, data: { kudiTenantId: p.tenant.id } })).count) throw new Error("espace déjà relié");
    await tx.organization.updateMany({ where: { id: orgId, planGranted: false }, data: { plan: planFromKudi(p.plan, p.option), memberLimit: p.maxUsers } });
    await audit(tx, { tenantId: orgId, actorId: userId, action: "organization.kudi_link", target: orgId });
  });
  await openSession(userId, orgId);
  return true;
}

/** Vrai si la session ouverte dans ce navigateur est bien celle de cette personne Kudi, dans l'espace relié. */
export async function sameAsKudi(tenantId: string, kudiUserId: string): Promise<boolean> {
  const s = await currentSession(); if (!s?.kudiLinked) return false;
  const [org, who] = await Promise.all([withTenant(s.tenantId, (tx) => tx.organization.findUnique({ where: { id: s.tenantId }, select: { kudiTenantId: true } })), db().externalIdentity.findUnique({ where: { issuer_subject: { issuer: "kudi", subject: kudiUserId } }, select: { userId: true } })]);
  return org?.kudiTenantId === tenantId && who?.userId === s.userId;
}

/** Compteur affiché dans Kudi : un nombre, jamais un contenu. Jeton chiffré par Kudi, valable une minute. */
const Count = z.object({ v: z.literal(1), kind: z.literal("unread"), exp: z.number(), tenantId: z.uuid(), userId: z.uuid() });
export async function unreadForKudi(raw: string): Promise<{ joined: boolean; unread: number; mentions: number } | null> {
  const c = kudiConfig(), r = c && Count.safeParse(unseal(raw, c.secret));
  if (!r?.success || r.data.exp * 1000 < Date.now()) return null;
  const none = { joined: false, unread: 0, mentions: 0 }, { tenantId, userId } = r.data;
  const [org, who] = await Promise.all([withLookup(tenantId, (tx) => tx.organization.findFirst({ where: { kudiTenantId: tenantId }, select: { id: true } })), db().externalIdentity.findUnique({ where: { issuer_subject: { issuer: "kudi", subject: userId } }, select: { userId: true } })]);
  if (!org || !who) return none;
  return withTenant(org.id, async (tx) => {
    const m = await tx.membership.findUnique({ where: { tenantId_userId: { tenantId: org.id, userId: who.userId } }, select: { id: true, role: true, status: true } });
    if (m?.status !== "ACTIVE") return none;
    const list = (await listConversations(tx, { tenantId: org.id, userId: who.userId, membershipId: m.id, role: m.role, locale: "fr" } as AppSession)).filter((x) => x.joined);
    return { joined: true, unread: list.reduce((n, x) => n + x.unread, 0), mentions: list.reduce((n, x) => n + x.mentions, 0) };
  });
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
      await tx.joinLink.deleteMany();
      await leaveEverything(tx, ids);
      for (const id of ids) await audit(tx, { tenantId: org.id, actorId: null, action: "member.kudi_suspend", target: id });
      return ids;
    });
    for (const id of gone) await evictMember(org.id, id);
    suspended += gone.length;
  }
  return { suspended };
}

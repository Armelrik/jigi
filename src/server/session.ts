import "server-only";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import type { Role } from "@/domain/roles";
import type { PlanCode } from "@/domain/plans";
import { newToken, sha256 } from "./crypto";
import { db, withTenant, withUser } from "./db";
import { rememberLang } from "./i18n";

const PROD = process.env.NODE_ENV === "production";
export const COOKIE = PROD ? "__Host-jigi_session" : "jigi_session";
const HOUR = 3_600_000;
/** Web : 12 h au plus. Application mobile (jeton dans le trousseau du téléphone) : 30 jours. */
const TTL = { web: 12 * HOUR, mobile: 30 * 24 * HOUR };

export interface AppSession {
  id: string; userId: string; email: string | null; phone: string | null; name: string; emailVerified: boolean; phoneVerified: boolean; locale: string;
  tenantId: string; tenantName: string; plan: PlanCode; memberLimit: number | null; timezone: string; kudiLinked: boolean;
  membershipId: string; role: Role; title: string | null; presence: "AUTO" | "BUSY" | "DND";
}

export async function openSession(userId: string, tenantId: string | null, client: "web" | "mobile" = "web") {
  const token = newToken();
  await db().session.create({ data: { userId, tokenHash: sha256(token), activeTenantId: tenantId, client, userAgent: (await headers()).get("user-agent")?.slice(0, 200), expiresAt: new Date(Date.now() + TTL[client]) } });
  if (client === "web") await rememberLang((await db().user.findUniqueOrThrow({ where: { id: userId }, select: { locale: true } })).locale);
  if (client === "web") (await cookies()).set(COOKIE, token, { httpOnly: true, secure: PROD, sameSite: "lax", path: "/", maxAge: TTL.web / 1000 });
  return token;
}

async function presented(): Promise<{ token: string; client: "web" | "mobile" } | null> {
  const bearer = /^Bearer ([\w-]{43})$/.exec((await headers()).get("authorization") ?? "")?.[1];
  if (bearer) return { token: bearer, client: "mobile" };
  const c = (await cookies()).get(COOKIE)?.value;
  return c ? { token: c, client: "web" } : null;
}

export async function closeSession() {
  const p = await presented();
  if (p) {
    await db().session.updateMany({ where: { tokenHash: sha256(p.token) }, data: { revokedAt: new Date() } });
    await db().pushSubscription.deleteMany({ where: { session: { tokenHash: sha256(p.token) } } });
  }
  (await cookies()).delete(COOKIE);
}

/** Session valide et organisation active. L'appartenance est relue à chaque requête : une révocation est immédiate. */
export const currentSession = cache(async (): Promise<AppSession | null> => {
  const p = await presented();
  if (!p) return null;
  const row = await db().session.findUnique({ where: { tokenHash: sha256(p.token) }, include: { user: true } });
  if (!row || row.revokedAt || row.expiresAt < new Date() || row.client !== p.client) return null;
  if (Date.now() - row.lastSeenAt.getTime() > 10 * 60_000) await db().session.update({ where: { id: row.id }, data: { lastSeenAt: new Date() } });
  let tenantId = row.activeTenantId;
  const mine = await withUser(row.userId, (tx) => tx.membership.findMany({ where: { userId: row.userId, status: "ACTIVE" }, orderBy: { createdAt: "asc" }, select: { tenantId: true } }));
  if (!mine.some((m) => m.tenantId === tenantId)) tenantId = mine[0]?.tenantId ?? null;
  if (!tenantId) return null;
  const { org, m } = await withTenant(tenantId, async (tx) => {
    const org = await tx.organization.findUniqueOrThrow({ where: { id: tenantId } });
    const m = await tx.membership.findUniqueOrThrow({ where: { tenantId_userId: { tenantId, userId: row.userId } } });
    // Présence indicative, écrite au plus une fois par minute.
    if (!m.lastSeenAt || Date.now() - m.lastSeenAt.getTime() > 60_000) await tx.membership.update({ where: { id: m.id }, data: { lastSeenAt: new Date() } });
    return { org, m };
  });
  if (tenantId !== row.activeTenantId) await db().session.update({ where: { id: row.id }, data: { activeTenantId: tenantId } });
  return {
    id: row.id, userId: row.userId, email: row.user.email, name: row.user.displayName, phone: row.user.phone, emailVerified: !!row.user.emailVerifiedAt, phoneVerified: !!row.user.phoneVerifiedAt, locale: row.user.locale,
    tenantId, tenantName: org.name, plan: org.plan, memberLimit: org.memberLimit, timezone: org.timezone, kudiLinked: !!org.kudiTenantId,
    membershipId: m.id, role: m.role, title: m.title, presence: m.presence,
  };
});

export async function requirePageSession() {
  return (await currentSession()) ?? redirect("/connexion");
}

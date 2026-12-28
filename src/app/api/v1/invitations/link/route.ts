import { can } from "@/domain/roles";
import { audit } from "@/server/audit";
import { newToken } from "@/server/crypto";
import { withTenant } from "@/server/db";
import { emailEnabled } from "@/server/email";
import { appUrl } from "@/server/env";
import { ApiError, authed, forbidden, rateLimit } from "@/server/http";
import type { AppSession } from "@/server/session";

const allow = (s: AppSession) => { if (!can(s.role, "members.manage")) throw forbidden(); };
const dto = (l: { token: string; uses: number; expiresAt: Date }) => ({ url: `${appUrl()}/rejoindre/${l.token}`, uses: l.uses, expiresAt: l.expiresAt.toISOString() });

export const GET = authed(async ({ s }) => {
  allow(s);
  const l = await withTenant(s.tenantId, (tx) => tx.joinLink.findFirst({ where: { expiresAt: { gt: new Date() } } }));
  return { link: l && dto(l) };
});
/** Crée le lien, ou le remplace : l'ancien cesse aussitôt de fonctionner. */
export const POST = authed(async ({ s }) => {
  allow(s);
  if (emailEnabled() && !s.emailVerified) throw new ApiError(403, "unverified", "Confirmez d'abord votre adresse e-mail.");
  await rateLimit(`link:${s.tenantId}`, 20, 60);
  const data = { token: newToken(), createdBy: s.membershipId, uses: 0, expiresAt: new Date(Date.now() + 7 * 86_400_000) };
  return withTenant(s.tenantId, async (tx) => {
    const l = await tx.joinLink.upsert({ where: { tenantId: s.tenantId }, create: { tenantId: s.tenantId, ...data }, update: data });
    await audit(tx, { tenantId: s.tenantId, actorId: s.userId, action: "member.link" });
    return { link: dto(l) };
  });
});
export const DELETE = authed(async ({ s }) => {
  allow(s);
  await withTenant(s.tenantId, async (tx) => { await tx.joinLink.deleteMany(); await audit(tx, { tenantId: s.tenantId, actorId: s.userId, action: "member.link_cancel" }); });
});

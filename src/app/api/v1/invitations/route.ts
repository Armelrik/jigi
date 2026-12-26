import { z } from "zod";
import { assignableRoles, can } from "@/domain/roles";
import { memberLimit } from "@/domain/plans";
import { Email } from "@/lib/schemas";
import { audit } from "@/server/audit";
import { newToken, sha256 } from "@/server/crypto";
import { db, withTenant } from "@/server/db";
import { emailEnabled, sendEmail } from "@/server/email";
import { appUrl } from "@/server/env";
import { translator } from "@/server/i18n";
import { ApiError, authed, forbidden, rateLimit } from "@/server/http";

export const GET = authed(async ({ s }) => {
  if (!can(s.role, "members.manage")) throw forbidden();
  const rows = await withTenant(s.tenantId, (tx) => tx.invitation.findMany({ where: { acceptedAt: null, expiresAt: { gt: new Date() } }, orderBy: { createdAt: "desc" } }));
  return rows.map((i) => ({ id: i.id, email: i.email, role: i.role, expiresAt: i.expiresAt.toISOString() }));
});
export const POST = authed(async ({ s, read }) => {
  if (!can(s.role, "members.manage")) throw forbidden();
  const b = await read(z.object({ email: Email, role: z.enum(["ADMIN", "MANAGER", "MEMBER"]).default("MEMBER") }));
  if (!assignableRoles(s.role).includes(b.role)) throw forbidden("Vous ne pouvez pas attribuer ce rôle.");
  if (emailEnabled() && !s.emailVerified) throw new ApiError(403, "unverified", "Confirmez d'abord votre adresse e-mail.");
  await rateLimit(`invite:${s.tenantId}`, 50, 60);
  const token = newToken();
  await withTenant(s.tenantId, async (tx) => {
    if (await tx.membership.findFirst({ where: { status: "ACTIVE", user: { email: b.email } } })) throw new ApiError(409, "member", "Cette personne est déjà membre.");
    const max = memberLimit(s.plan, s.memberLimit);
    if (max !== null && (await tx.membership.count({ where: { status: "ACTIVE" } })) >= max) throw new ApiError(409, "member_limit", `Votre offre est limitée à ${max} membres.`);
    // Une nouvelle invitation remplace la précédente.
    await tx.invitation.deleteMany({ where: { email: b.email, acceptedAt: null } });
    await tx.invitation.create({ data: { tenantId: s.tenantId, email: b.email, role: b.role, tokenHash: sha256(token), invitedBy: s.membershipId, expiresAt: new Date(Date.now() + 7 * 86_400_000) } });
    await audit(tx, { tenantId: s.tenantId, actorId: s.userId, action: "member.invite", detail: { role: b.role } });
  });
  const url = `${appUrl()}/invitation/${token}`;
  // Compte existant : sa langue ; sinon celle de la personne qui invite.
  const { t } = translator((await db().user.findUnique({ where: { email: b.email }, select: { locale: true } }))?.locale ?? s.locale);
  const sent = await sendEmail({ to: b.email, subject: t`${s.name} vous invite sur Jigi`, intro: t`${s.name} vous invite à rejoindre l'espace « ${s.tenantName} » sur Jigi.`, button: t("Rejoindre l'espace"), url, note: t("Invitation valable 7 jours.") });
  return { sent, url };
});

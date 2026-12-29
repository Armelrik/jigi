import { canManageMember } from "@/domain/roles";
import { issue } from "@/server/account";
import { audit } from "@/server/audit";
import { db, withTenant, withUser } from "@/server/db";
import { appUrl } from "@/server/env";
import { ApiError, authed, forbidden, notFound, rateLimit } from "@/server/http";
/**
 * Lien de nouveau mot de passe, remis en main propre ou par WhatsApp à un collègue inscrit avec son seul numéro : il n'a pas
 * d'e-mail pour s'en sortir. Refusé dès que le compte sert ailleurs, pour qu'un espace n'ouvre jamais la porte d'un autre.
 */
export const POST = authed(async ({ s, params }) => {
  const m = await withTenant(s.tenantId, (tx) => tx.membership.findFirst({ where: { id: params.id, status: "ACTIVE" }, include: { user: true } }));
  if (!m) throw notFound("Membre");
  if (m.id === s.membershipId || !canManageMember(s.role, m.role)) throw forbidden();
  if (m.user.email) throw new ApiError(409, "has_email", "Cette personne a une adresse e-mail : elle peut utiliser « Mot de passe oublié ».");
  const spaces = await withUser(m.userId, (tx) => tx.membership.count({ where: { userId: m.userId, status: "ACTIVE" } }));
  if (spaces !== 1 || (await db().operator.count({ where: { userId: m.userId } }))) throw new ApiError(403, "shared", "Ce compte sert aussi dans un autre espace : seul son titulaire peut changer son mot de passe.");
  await rateLimit(`help:${s.tenantId}`, 20, 60);
  await db().userToken.deleteMany({ where: { userId: m.userId, purpose: "HELP" } });
  const token = await issue(m.userId, "HELP", 24);
  await withTenant(s.tenantId, (tx) => audit(tx, { tenantId: s.tenantId, actorId: s.userId, action: "member.password_link", target: m.id }));
  return { url: `${appUrl()}/reinitialiser/${token}` };
});

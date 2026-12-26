import { z } from "zod";
import { assignableRoles, canManageMember } from "@/domain/roles";
import { audit } from "@/server/audit";
import { withTenant, type Tx } from "@/server/db";
import { ApiError, authed, forbidden, notFound } from "@/server/http";
import { evictMember } from "@/server/meetings";
import type { AppSession } from "@/server/session";

async function target(tx: Tx, s: AppSession, id: string) {
  const m = await tx.membership.findFirst({ where: { id, status: "ACTIVE" } });
  if (!m) throw notFound("Membre");
  if (m.id === s.membershipId || !canManageMember(s.role, m.role)) throw forbidden();
  return m;
}
export const PATCH = authed(async ({ s, params, read }) => {
  const { role } = await read(z.object({ role: z.enum(["OWNER", "ADMIN", "MANAGER", "MEMBER"]) }));
  await withTenant(s.tenantId, async (tx) => {
    const m = await target(tx, s, params.id!);
    if (role === "OWNER") {
      // Transfert de propriété : l'ancien propriétaire devient administrateur.
      if (s.role !== "OWNER") throw forbidden("Seul le propriétaire peut transférer son rôle.");
      await tx.membership.update({ where: { id: s.membershipId }, data: { role: "ADMIN" } });
    } else if (!assignableRoles(s.role).includes(role)) throw forbidden();
    await tx.membership.update({ where: { id: m.id }, data: { role } });
    await audit(tx, { tenantId: s.tenantId, actorId: s.userId, action: "member.role", target: m.id, detail: { from: m.role, to: role } });
  });
});
/** Révocation : perte immédiate de l'accès à l'API, aux conversations et aux réunions en cours. */
export const DELETE = authed(async ({ s, params }) => {
  await withTenant(s.tenantId, async (tx) => {
    const m = await target(tx, s, params.id!);
    if ((await tx.membership.updateMany({ where: { id: m.id, status: "ACTIVE" }, data: { status: "REVOKED" } })).count === 0) throw new ApiError(409, "state", "Membre déjà retiré.");
    await tx.teamMember.deleteMany({ where: { membershipId: m.id } });
    await tx.conversationMember.deleteMany({ where: { membershipId: m.id, conversation: { kind: "CHANNEL" } } });
    await audit(tx, { tenantId: s.tenantId, actorId: s.userId, action: "member.revoke", target: m.id });
  });
  await evictMember(s.tenantId, params.id!);
});

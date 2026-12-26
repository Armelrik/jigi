import { can } from "@/domain/roles";
import { audit } from "@/server/audit";
import { withTenant } from "@/server/db";
import { authed, forbidden } from "@/server/http";
export const DELETE = authed(async ({ s, params }) => {
  if (!can(s.role, "members.manage")) throw forbidden();
  await withTenant(s.tenantId, async (tx) => {
    await tx.invitation.deleteMany({ where: { id: params.id, acceptedAt: null } });
    await audit(tx, { tenantId: s.tenantId, actorId: s.userId, action: "member.invite_cancel", target: params.id });
  });
});

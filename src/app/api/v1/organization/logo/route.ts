import { can } from "@/domain/roles";
import { audit } from "@/server/audit";
import { withTenant } from "@/server/db";
import { authed, forbidden, rateLimit } from "@/server/http";
import { PictureBody, removePicture, setPicture } from "@/server/pictures";
export const PUT = authed(async ({ s, read }) => {
  if (!can(s.role, "org.manage")) throw forbidden();
  const { data } = await read(PictureBody); await rateLimit(`picture:${s.userId}`, 30, 60);
  return withTenant(s.tenantId, async (tx) => { const r = await setPicture(tx, s, null, data); await audit(tx, { tenantId: s.tenantId, actorId: s.userId, action: "organization.logo" }); return r; });
});
export const DELETE = authed(async ({ s }) => {
  if (!can(s.role, "org.manage")) throw forbidden();
  await withTenant(s.tenantId, async (tx) => { await removePicture(tx, null); await audit(tx, { tenantId: s.tenantId, actorId: s.userId, action: "organization.logo" }); });
});

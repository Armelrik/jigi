import { withTenant } from "@/server/db";
import { authed, rateLimit } from "@/server/http";
import { PictureBody, removePicture, setPicture } from "@/server/pictures";
/** Photo de la personne dans cet espace. */
export const PUT = authed(async ({ s, read }) => { const { data } = await read(PictureBody); await rateLimit(`picture:${s.userId}`, 30, 60); return withTenant(s.tenantId, (tx) => setPicture(tx, s, s.membershipId, data)); });
export const DELETE = authed(async ({ s }) => { await withTenant(s.tenantId, (tx) => removePicture(tx, s.membershipId)); });

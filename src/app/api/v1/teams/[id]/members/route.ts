import { z } from "zod";
import { withTenant } from "@/server/db";
import { authed, notFound } from "@/server/http";
import { addToTeam, removeFromTeam, setLead } from "@/server/teams";
export const POST = authed(async ({ s, params, read }) => { const b = await read(z.object({ memberIds: z.array(z.uuid()).min(1).max(200) })); await withTenant(s.tenantId, (tx) => addToTeam(tx, s, params.id!, b.memberIds)); });
export const PATCH = authed(async ({ s, params, read }) => { const b = await read(z.object({ memberId: z.uuid(), lead: z.boolean() })); await withTenant(s.tenantId, (tx) => setLead(tx, s, params.id!, b.memberId, b.lead)); });
/** Sans membre indiqué : quitter l'équipe. */
export const DELETE = authed(async ({ s, params, query }) => { const id = z.uuid().safeParse(query.get("memberId") ?? s.membershipId); if (!id.success) throw notFound("Membre"); await withTenant(s.tenantId, (tx) => removeFromTeam(tx, s, params.id!, id.data)); });

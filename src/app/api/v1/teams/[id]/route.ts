import { z } from "zod";
import { withTenant } from "@/server/db";
import { authed } from "@/server/http";
import { deleteTeam, updateTeam } from "@/server/teams";
import { Name } from "@/lib/schemas";
export const PATCH = authed(async ({ s, params, read }) => { const b = await read(z.object({ name: Name("le nom de l'équipe").optional(), description: z.string().trim().max(300).optional() })); await withTenant(s.tenantId, (tx) => updateTeam(tx, s, params.id!, b)); });
export const DELETE = authed(({ s, params }) => withTenant(s.tenantId, (tx) => deleteTeam(tx, s, params.id!)));

import { z } from "zod";
import { withTenant } from "@/server/db";
import { authed } from "@/server/http";
import { updateSite } from "@/server/sites";
export const PATCH = authed(async ({ s, params, read }) => { const b = await read(z.object({ name: z.string().trim().min(1).max(80).optional(), archived: z.boolean().optional() })); await withTenant(s.tenantId, (tx) => updateSite(tx, s, params.id!, b)); });

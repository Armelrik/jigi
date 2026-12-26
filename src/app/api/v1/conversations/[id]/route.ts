import { z } from "zod";
import { withTenant } from "@/server/db";
import { renameGroup } from "@/server/groups";
import { authed } from "@/server/http";
/** Nom d'un groupe ; vide pour afficher ses membres. */
export const PATCH = authed(async ({ s, params, read }) => { const { name } = await read(z.object({ name: z.string().trim().max(80) })); await withTenant(s.tenantId, (tx) => renameGroup(tx, s, params.id!, name)); });

import { z } from "zod";
import { withTenant } from "@/server/db";
import { deleteFolder, renameFolder } from "@/server/folders";
import { authed } from "@/server/http";
export const PATCH = authed(async ({ s, params, read }) => { const { name } = await read(z.object({ name: z.string().trim().min(1).max(60) })); await withTenant(s.tenantId, (tx) => renameFolder(tx, s, params.id!, name)); });
export const DELETE = authed(({ s, params }) => withTenant(s.tenantId, (tx) => deleteFolder(tx, s, params.id!)));

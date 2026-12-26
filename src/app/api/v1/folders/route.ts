import { z } from "zod";
import { withTenant } from "@/server/db";
import { createFolder, listFolders } from "@/server/folders";
import { authed } from "@/server/http";
export const GET = authed(({ s }) => withTenant(s.tenantId, (tx) => listFolders(tx, s)));
export const POST = authed(async ({ s, read }) => { const { name } = await read(z.object({ name: z.string().trim().min(1).max(60) })); return withTenant(s.tenantId, (tx) => createFolder(tx, s, name)); });

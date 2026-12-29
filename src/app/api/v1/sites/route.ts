import { z } from "zod";
import { withTenant } from "@/server/db";
import { authed } from "@/server/http";
import { createSite, listSites } from "@/server/sites";
export const GET = authed(({ s }) => withTenant(s.tenantId, (tx) => listSites(tx, s)));
export const POST = authed(async ({ s, read }) => { const b = await read(z.object({ name: z.string().trim().min(1).max(80), conversationId: z.uuid() })); return withTenant(s.tenantId, (tx) => createSite(tx, s, b)); });

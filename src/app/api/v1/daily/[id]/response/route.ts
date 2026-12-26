import { z } from "zod";
import { answer } from "@/server/daily";
import { withTenant } from "@/server/db";
import { authed } from "@/server/http";
export const POST = authed(async ({ s, params, read }) => {
  const p = await read(z.object({ absent: z.boolean().default(false), answers: z.array(z.string().trim().max(2000, "Une réponse dépasse 2 000 caractères.")).max(6).default([]) }));
  await withTenant(s.tenantId, (tx) => answer(tx, s, params.id!, p));
});

import { z } from "zod";
import { answer } from "@/server/daily";
import { withTenant } from "@/server/db";
import { authed } from "@/server/http";
export const POST = authed(async ({ s, params, read }) => {
  const p = await read(z.object({ absent: z.boolean().default(false), answers: z.array(z.string().trim().max(2000, "Une réponse dépasse 2 000 caractères.")).max(6).default([]), voices: z.array(z.uuid().nullable()).max(6).refine((v) => { const f = v.filter(Boolean); return new Set(f).size === f.length; }).optional() }));
  await withTenant(s.tenantId, (tx) => answer(tx, s, params.id!, p));
});

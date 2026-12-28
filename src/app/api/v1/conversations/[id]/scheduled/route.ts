import { z } from "zod";
import { withTenant } from "@/server/db";
import { authed } from "@/server/http";
import { listScheduled, schedule } from "@/server/scheduled";
export const GET = authed(({ s, params }) => withTenant(s.tenantId, (tx) => listScheduled(tx, s, params.id!)));
export const POST = authed(async ({ s, params, read }) => {
  const b = await read(z.object({ body: z.string().trim().min(1, "Le message est vide.").max(8000, "Le message est trop long (8 000 caractères au plus)."), sendAt: z.iso.datetime() }));
  return withTenant(s.tenantId, (tx) => schedule(tx, s, params.id!, b));
});

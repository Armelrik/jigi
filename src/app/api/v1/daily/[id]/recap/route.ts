import { z } from "zod";
import { publishRecap } from "@/server/daily";
import { withTenant } from "@/server/db";
import { authed } from "@/server/http";
export const POST = authed(async ({ s, params, read }) => {
  const p = await read(z.object({ clientId: z.uuid(), jobId: z.uuid().optional(), text: z.string().trim().min(1, "Le récapitulatif est vide.").max(8000, "Le récapitulatif dépasse 8 000 caractères.") }));
  await withTenant(s.tenantId, (tx) => publishRecap(tx, s, params.id!, p));
});

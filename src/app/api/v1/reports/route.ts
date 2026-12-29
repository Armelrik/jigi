import { z } from "zod";
import { withTenant } from "@/server/db";
import { ApiError, authed } from "@/server/http";
import { listReports } from "@/server/sites";
const Query = z.object({ site: z.uuid().optional(), du: z.coerce.date().optional(), au: z.coerce.date().optional(), probleme: z.string().optional(), apres: z.uuid().optional() });
export const GET = authed(({ s, query }) => {
  const q = Query.safeParse(Object.fromEntries([...query].filter(([, v]) => v)));
  if (!q.success) throw new ApiError(422, "invalid", "Saisie invalide.");
  return withTenant(s.tenantId, (tx) => listReports(tx, s, { siteId: q.data.site, from: q.data.du, to: q.data.au, problem: !!q.data.probleme, after: q.data.apres }));
});

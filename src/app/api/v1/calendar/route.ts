import { withTenant } from "@/server/db";
import { ApiError, authed } from "@/server/http";
import { calendar } from "@/server/meetings";
/** Réunions planifiées de la personne entre deux instants, deux mois au plus. */
export const GET = authed(({ s, query }) => {
  const from = new Date(query.get("de") ?? ""), to = new Date(query.get("a") ?? "");
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime()) || to <= from || to.getTime() - from.getTime() > 62 * 86_400_000) throw new ApiError(422, "invalid", "Période invalide.");
  return withTenant(s.tenantId, (tx) => calendar(tx, s, from, to));
});

import "server-only";
import { db } from "./db";
import { ApiError, authed, notFound } from "./http";
import type { AppSession } from "./session";

export const isOperator = async (userId: string) => (await db().operator.count({ where: { userId } })) > 0;
/** Gestion de Jigi : inscrit en base, adresse confirmée, double authentification active. */
export async function operatorAccess(s: AppSession): Promise<"ok" | "mfa" | "no"> {
  if (!(await isOperator(s.userId))) return "no";
  return s.emailVerified && (await db().user.count({ where: { id: s.userId, totpEnabledAt: { not: null } } })) ? "ok" : "mfa";
}
/** Route de la console : pour tout autre compte, elle n'existe pas. Le site web seulement, où la session dure 12 h. */
export const operated = (fn: Parameters<typeof authed>[0]) => authed(async (c) => {
  const a = c.req.headers.get("authorization") ? "no" : await operatorAccess(c.s);
  if (a === "no") throw notFound("Page");
  if (a === "mfa") throw new ApiError(403, "operator_mfa", "Confirmez votre adresse e-mail et activez la double authentification.");
  return fn(c);
});

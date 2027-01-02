import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import { seal, unseal } from "./crypto";
import { withTenant } from "./db";
import { kudiConfig } from "./env";
import { ApiError } from "./http";
import { burn } from "./kudi";
import { openSession } from "./session";

/**
 * Connexion de l'application par Kudi. Le téléphone garde un secret et n'en montre que l'empreinte ; le navigateur
 * rapporte un code chiffré, valable cinq minutes et une seule fois, inutile sans ce secret.
 */
export const APP_COOKIE = "jigi_kudi_app";
export const isChallenge = (v: string | null | undefined): v is string => !!v && /^[\w-]{43}$/.test(v);
const Code = z.object({ jti: z.uuid(), exp: z.number(), userId: z.uuid(), tenantId: z.uuid(), challenge: z.string() });

export function appCode(userId: string, tenantId: string, challenge: string): string {
  return seal({ jti: randomUUID(), exp: Date.now() + 5 * 60_000, userId, tenantId, challenge } satisfies z.infer<typeof Code>, kudiConfig()!.secret, "app-code");
}
export async function enterApp(code: string, verifier: string): Promise<string> {
  const c = kudiConfig(), r = c && Code.safeParse(unseal(code, c.secret, "app-code"));
  const refused = () => new ApiError(410, "app_code", "La connexion par Kudi a expiré. Recommencez.");
  if (!r?.success || r.data.exp < Date.now() || createHash("sha256").update(verifier).digest("base64url") !== r.data.challenge || !(await burn(r.data.jti))) throw refused();
  const { userId, tenantId } = r.data;
  const m = await withTenant(tenantId, (tx) => tx.membership.findUnique({ where: { tenantId_userId: { tenantId, userId } }, select: { status: true } }));
  if (m?.status !== "ACTIVE") throw refused();
  return openSession(userId, tenantId, "mobile");
}

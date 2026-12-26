import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { seal, unseal } from "./crypto";
import { db } from "./db";
import { ApiError } from "./http";

/**
 * L'application mobile ouvre les appels dans le navigateur du téléphone : ce jeton (60 secondes, usage unique, lié à une
 * réunion) y transporte l'identité du membre, sans quoi il arriverait comme invité externe.
 */
const Token = z.object({ jti: z.uuid(), exp: z.number(), code: z.string(), userId: z.uuid(), tenantId: z.uuid() });
const key = () => { const s = process.env.LIVEKIT_API_SECRET; if (!s) throw new ApiError(503, "media", "Le service vidéo n'est pas configuré."); return `handoff:${s}`; };
export const issueHandoff = (p: { code: string; userId: string; tenantId: string }) => seal({ ...p, jti: randomUUID(), exp: Date.now() + 60_000 }, key());
export async function redeemHandoff(raw: string, code: string) {
  const p = Token.safeParse(unseal(raw, key()));
  if (!p.success || p.data.exp < Date.now() || p.data.code !== code) return null;
  const fresh = await db().externalReceipt.createMany({ data: [{ provider: "handoff", eventId: p.data.jti }], skipDuplicates: true });
  return fresh.count === 1 ? p.data : null;
}

import { z } from "zod";
import { verifyPassword } from "@/server/crypto";
import { db } from "@/server/db";
import { ApiError, clientIp, open, rateLimit } from "@/server/http";
import { requireSecondFactor } from "@/server/security";
import { openSession } from "@/server/session";
import { contactKey, findUser, parseContact } from "@/server/contact";

const Body = z.object({ /** `email` : ancien nom, envoyé par les applications déjà installées. */ login: z.string().max(200).optional(), email: z.string().max(200).optional(), password: z.string().max(200), code: z.string().max(30).optional(), client: z.enum(["web", "mobile"]).default("web") });
export const POST = open(async ({ read }) => {
  const b = await read(Body), who = parseContact(b.login ?? b.email), key = contactKey(who);
  await rateLimit(`login-ip:${await clientIp()}`, 60, 15);
  await rateLimit(`login:${key}`, 10, 15);
  const u = await findUser(who);
  if (!(await verifyPassword(b.password, u?.passwordHash)) || !u) throw new ApiError(401, "credentials", "Identifiant ou mot de passe incorrect.");
  await requireSecondFactor(u, b.code);
  await db().rateHit.deleteMany({ where: { bucket: `login:${key}` } });
  const token = await openSession(u.id, null, b.client);
  return b.client === "mobile" ? { token } : { ok: true };
});

import { z } from "zod";
import { verifyPassword } from "@/server/crypto";
import { db } from "@/server/db";
import { ApiError, clientIp, open, rateLimit } from "@/server/http";
import { requireSecondFactor } from "@/server/security";
import { openSession } from "@/server/session";
import { Email } from "@/lib/schemas";

const Body = z.object({ email: Email, password: z.string().max(200), code: z.string().max(30).optional(), client: z.enum(["web", "mobile"]).default("web") });
export const POST = open(async ({ read }) => {
  const b = await read(Body);
  await rateLimit(`login-ip:${await clientIp()}`, 60, 15);
  await rateLimit(`login:${b.email}`, 10, 15);
  const u = await db().user.findUnique({ where: { email: b.email } });
  if (!(await verifyPassword(b.password, u?.passwordHash)) || !u) throw new ApiError(401, "credentials", "Adresse e-mail ou mot de passe incorrect.");
  await requireSecondFactor(u, b.code);
  await db().rateHit.deleteMany({ where: { bucket: `login:${b.email}` } });
  const token = await openSession(u.id, null, b.client);
  return b.client === "mobile" ? { token } : { ok: true };
});

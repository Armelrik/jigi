import { z } from "zod";
import { consumeToken } from "@/server/account";
import { hashPassword, passwordError } from "@/server/crypto";
import { db } from "@/server/db";
import { ApiError, clientIp, open, rateLimit } from "@/server/http";
export const POST = open(async ({ read }) => {
  const b = await read(z.object({ token: z.string().max(100), password: z.string() }));
  await rateLimit(`reset:${await clientIp()}`, 20, 60);
  const err = passwordError(b.password);
  if (err) throw new ApiError(422, "password", err);
  const userId = await consumeToken(b.token, "RESET");
  if (!userId) throw new ApiError(410, "expired", "Ce lien a expiré ou a déjà servi.");
  await db().user.update({ where: { id: userId }, data: { passwordHash: await hashPassword(b.password), emailVerifiedAt: new Date() } });
  await db().session.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } });
  await db().pushSubscription.deleteMany({ where: { userId } });
});

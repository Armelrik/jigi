import { z } from "zod";
import { consumeToken } from "@/server/account";
import { db } from "@/server/db";
import { ApiError, clientIp, open, rateLimit } from "@/server/http";
export const POST = open(async ({ read }) => {
  const { token } = await read(z.object({ token: z.string().max(100) }));
  await rateLimit(`verify-ip:${await clientIp()}`, 30, 60);
  const id = await consumeToken(token, "VERIFY");
  if (!id) throw new ApiError(410, "expired", "Ce lien a expiré ou a déjà servi.");
  await db().user.update({ where: { id }, data: { emailVerifiedAt: new Date() } });
});

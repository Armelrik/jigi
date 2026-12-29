import { z } from "zod";
import { consumeToken } from "@/server/account";
import { checkCode, parseContact } from "@/server/contact";
import { hashPassword, passwordError } from "@/server/crypto";
import { db } from "@/server/db";
import { ApiError, clientIp, open, rateLimit } from "@/server/http";
export const POST = open(async ({ read }) => {
  const b = await read(z.object({ token: z.string().max(100).optional(), phone: z.string().max(40).optional(), code: z.string().max(12).optional(), password: z.string() }));
  await rateLimit(`reset:${await clientIp()}`, 20, 60);
  const err = passwordError(b.password);
  if (err) throw new ApiError(422, "password", err);
  // Trois preuves possibles : le lien reçu par e-mail, le code reçu par SMS, ou le lien remis par un administrateur (qui ne confirme rien).
  let userId: string | null, proof = {};
  if (b.phone) { const { phone } = parseContact(b.phone); userId = await checkCode(phone ?? "", b.code ?? ""); proof = { phoneVerifiedAt: new Date() }; }
  else if ((userId = await consumeToken(b.token ?? "", "RESET"))) proof = { emailVerifiedAt: new Date() };
  else userId = await consumeToken(b.token ?? "", "HELP");
  if (!userId) throw new ApiError(410, "expired", "Ce lien a expiré ou a déjà servi.");
  await db().user.update({ where: { id: userId }, data: { passwordHash: await hashPassword(b.password), ...proof } });
  await db().session.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } });
  await db().pushSubscription.deleteMany({ where: { userId } });
});

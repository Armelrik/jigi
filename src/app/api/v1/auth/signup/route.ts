import { z } from "zod";
import { hashPassword, passwordError } from "@/server/crypto";
import { db } from "@/server/db";
import { ApiError, clientIp, open, rateLimit } from "@/server/http";
import { pageLang } from "@/server/i18n";
import { createOrganization } from "@/server/org";
import { openSession } from "@/server/session";
import { sendVerification } from "@/server/account";
import { Email, Name } from "@/lib/schemas";

const Body = z.object({ organization: Name("le nom de l'entreprise"), name: Name("votre nom"), email: Email, password: z.string() });
export const POST = open(async ({ read }) => {
  const b = await read(Body);
  await rateLimit(`signup:${await clientIp()}`, 10, 60);
  const err = passwordError(b.password);
  if (err) throw new ApiError(422, "password", err);
  const locale = await pageLang(), passwordHash = await hashPassword(b.password);
  if (await db().user.findUnique({ where: { email: b.email } })) throw new ApiError(409, "email_taken", "Un compte existe déjà avec cette adresse. Connectez-vous.");
  const r = await db().$transaction(async (tx) => {
    const u = await tx.user.create({ data: { email: b.email, displayName: b.name, passwordHash, locale } });
    return { userId: u.id, ...(await createOrganization(tx, { name: b.organization, ownerId: u.id })) };
  });
  await sendVerification(r.userId, b.email);
  await openSession(r.userId, r.tenantId);
});

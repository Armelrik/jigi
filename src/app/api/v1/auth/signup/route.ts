import { z } from "zod";
import { hashPassword, passwordError } from "@/server/crypto";
import { db } from "@/server/db";
import { ApiError, clientIp, open, rateLimit } from "@/server/http";
import { pageLang } from "@/server/i18n";
import { createOrganization } from "@/server/org";
import { openSession } from "@/server/session";
import { sendVerification } from "@/server/account";
import { findUser, limitSms, parseContact, sendCode, taken } from "@/server/contact";
import { Name } from "@/lib/schemas";

const Body = z.object({ organization: Name("le nom de l'entreprise"), name: Name("votre nom"), login: z.string().max(200).optional(), email: z.string().max(200).optional(), password: z.string() });
export const POST = open(async ({ read }) => {
  const b = await read(Body), who = parseContact(b.login ?? b.email);
  await rateLimit(`signup:${await clientIp()}`, 10, 60);
  const err = passwordError(b.password);
  if (err) throw new ApiError(422, "password", err);
  const locale = await pageLang(), passwordHash = await hashPassword(b.password);
  if (await findUser(who)) throw taken(who);
  // Un numéro seul doit pouvoir être confirmé : sans SMS, ni invitations ni mot de passe oublié.
  if (who.phone) await limitSms(who.phone, await clientIp());
  const r = await db().$transaction(async (tx) => {
    const u = await tx.user.create({ data: { ...who, displayName: b.name, passwordHash, locale } });
    return { userId: u.id, ...(await createOrganization(tx, { name: b.organization, ownerId: u.id })) };
  });
  if (who.email) await sendVerification(r.userId, who.email); else if (who.phone) await sendCode({ id: r.userId, phone: who.phone, locale });
  await openSession(r.userId, r.tenantId);
});

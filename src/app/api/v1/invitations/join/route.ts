import { z } from "zod";
import { findUser, parseContact, taken, type Contact } from "@/server/contact";
import { Name } from "@/lib/schemas";
import { sendVerification } from "@/server/account";
import { hashPassword, passwordError } from "@/server/crypto";
import { db, enterTenant, withLookup } from "@/server/db";
import { ApiError, clientIp, open, rateLimit } from "@/server/http";
import { pageLang } from "@/server/i18n";
import { addMember } from "@/server/org";
import { openSession } from "@/server/session";

const expired = () => new ApiError(410, "expired", "Ce lien n'est plus valable. Demandez-en un nouveau.");
/** Entrée par le lien partagé : toujours comme simple membre. Le lien ne prouve aucune adresse : elle reste à confirmer. */
export const POST = open(async ({ s, read }) => {
  const b = await read(z.object({ token: z.string().max(100), name: Name("votre nom").optional(), login: z.string().max(200).optional(), email: z.string().max(200).optional(), password: z.string().optional() }));
  await rateLimit(`accept:${await clientIp()}`, 30, 60);
  const link = await withLookup(b.token, (tx) => tx.joinLink.findFirst({ where: { token: b.token } }));
  if (!link || link.expiresAt < new Date()) throw expired();
  let passwordHash = "", who: Contact | undefined;
  if (!s) {
    const err = !b.name ? "Indiquez votre nom." : passwordError(b.password ?? "");
    if (err) throw new ApiError(422, "invalid", err);
    who = parseContact(b.login ?? b.email);
    if (await findUser(who)) throw taken(who);
    passwordHash = await hashPassword(b.password!);
  }
  const locale = await pageLang(), userId = await db().$transaction(async (tx) => {
    const id = s?.userId ?? (await tx.user.create({ data: { ...who!, displayName: b.name!, passwordHash, locale } })).id;
    await enterTenant(tx, link.tenantId);
    const member = await tx.membership.findUnique({ where: { tenantId_userId: { tenantId: link.tenantId, userId: id } } });
    if (member?.status === "ACTIVE") return id;
    // Une personne retirée ne revient pas par un lien qui circule encore.
    if (member) throw new ApiError(403, "revoked", "Votre accès à cet espace a été retiré. Demandez une invitation à votre nom.");
    if (!(await tx.joinLink.updateMany({ where: { token: b.token, expiresAt: { gt: new Date() } }, data: { uses: { increment: 1 } } })).count) throw expired();
    await addMember(tx, link.tenantId, id, "MEMBER");
    return id;
  });
  if (s) { await db().session.update({ where: { id: s.id }, data: { activeTenantId: link.tenantId } }); return; }
  if (who?.email) await sendVerification(userId, who.email);
  await openSession(userId, link.tenantId);
});

import { z } from "zod";
import { sendVerification } from "@/server/account";
import { findUser, parseContact, taken } from "@/server/contact";
import { db } from "@/server/db";
import { ApiError, authed } from "@/server/http";
import { confirmIdentity } from "@/server/security";
/** Ajoute un numéro (ou le change, ou le retire), ou une première adresse e-mail. Demande le mot de passe. */
export const PUT = authed(async ({ s, read }) => {
  const b = await read(z.object({ password: z.string().max(200).optional(), phone: z.string().max(40).nullish(), email: z.string().max(200).optional() }));
  if ((b.phone === undefined) === (b.email === undefined)) throw new ApiError(422, "invalid", "Saisie invalide.");
  const c = b.phone === null ? null : parseContact(b.phone ?? b.email);
  if (c && !!c.phone !== (b.phone !== undefined)) throw new ApiError(422, "invalid", b.phone !== undefined ? "Numéro de téléphone invalide. Vérifiez le pays et le nombre de chiffres." : "Adresse e-mail invalide.");
  if (c?.email && s.email) throw new ApiError(409, "email_set", "Votre compte a déjà une adresse e-mail.");
  if (!c && !s.email) throw new ApiError(409, "last", "Ajoutez d'abord une adresse e-mail : il faut garder un moyen de se connecter.");
  await confirmIdentity(s, b.password);
  if (c?.phone && c.phone === s.phone) return;
  if (c) { const other = await findUser(c); if (other) throw taken(c); }
  await db().userToken.deleteMany({ where: { userId: s.userId, purpose: "SMS" } });
  await db().user.update({ where: { id: s.userId }, data: c?.email ? { email: c.email, emailVerifiedAt: null } : { phone: c?.phone ?? null, phoneVerifiedAt: null } });
  if (c?.email) await sendVerification(s.userId, c.email);
});

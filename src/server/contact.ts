import "server-only";
import { randomInt, randomUUID } from "node:crypto";
import { normalizePhone } from "@/domain/phone";
import { Email } from "@/lib/schemas";
import { sha256 } from "./crypto";
import { db } from "./db";
import { emailEnabled } from "./email";
import { ApiError, rateLimit } from "./http";
import { translator } from "./i18n";
import type { AppSession } from "./session";
import { sendSms, smsEnabled, smsReaches } from "./sms";

/** E-mail ou numéro international : l'un des deux, déjà mis en forme. */
export type Contact = { email: string; phone?: undefined } | { phone: string; email?: undefined };
export function parseContact(raw: string | undefined): Contact {
  const v = (raw ?? "").trim();
  if (/^[+\d]/.test(v) && !v.includes("@")) {
    const phone = normalizePhone(v);
    if (!phone) throw new ApiError(422, "phone", "Numéro de téléphone invalide. Vérifiez le pays et le nombre de chiffres.");
    return { phone };
  }
  const email = Email.safeParse(v);
  if (!email.success) throw new ApiError(422, "invalid", "Adresse e-mail ou numéro de téléphone invalide.");
  return { email: email.data };
}
export const contactKey = (c: Contact) => c.email ?? c.phone;
export const findUser = (c: Contact) => (c.email ? db().user.findUnique({ where: { email: c.email } }) : db().user.findUnique({ where: { phone: c.phone } }));
export const taken = (c: Contact) => (c.email ? new ApiError(409, "email_taken", "Un compte existe déjà avec cette adresse. Connectez-vous.") : new ApiError(409, "phone_taken", "Un compte existe déjà avec ce numéro. Connectez-vous."));

/** Avant d'ouvrir son espace à d'autres : une adresse ou un numéro confirmé, dès que le serveur sait en confirmer. */
export function requireVerified(s: AppSession) {
  if (s.emailVerified || s.phoneVerified) return;
  if (s.email && emailEnabled()) throw new ApiError(403, "unverified", "Confirmez d'abord votre adresse e-mail.");
  if (s.phone && smsEnabled()) throw new ApiError(403, "unverified", "Confirmez d'abord votre numéro de téléphone.");
  if (emailEnabled()) throw new ApiError(403, "unverified", "Ajoutez d'abord une adresse e-mail dans Paramètres, puis confirmez-la.");
}

const MINUTES = 10;
// Le numéro fait partie de l'empreinte : un code demandé pour un numéro n'en confirme pas un autre.
const print = (id: string, phone: string, code: string) => sha256(`${id}:${phone}:${code}:${process.env.APP_SECRET ?? ""}`);
/** Limites d'envoi : chaque SMS est payant. */
export async function limitSms(phone: string, ip: string) {
  if (!smsEnabled()) throw new ApiError(503, "sms_unavailable", "L'envoi de SMS n'est pas disponible. Demandez à l'administrateur de votre espace un lien de nouveau mot de passe.");
  if (!smsReaches(phone)) throw new ApiError(422, "sms_country", "Nous n'envoyons pas encore de SMS dans ce pays. Utilisez une adresse e-mail.");
  await rateLimit(`sms-ip:${ip}`, 6, 60); await rateLimit(`sms:${phone}`, 3, 60); await rateLimit("sms-total", Number(process.env.SMS_HOURLY_MAX) || 200, 60);
}
export async function sendCode(u: { id: string; phone: string; locale: string }) {
  const id = randomUUID(), code = String(randomInt(1_000_000)).padStart(6, "0"), { t } = translator(u.locale);
  await db().userToken.deleteMany({ where: { userId: u.id, purpose: "SMS" } });
  await db().userToken.create({ data: { id, userId: u.id, purpose: "SMS", tokenHash: print(id, u.phone, code), expiresAt: new Date(Date.now() + MINUTES * 60_000) } });
  return sendSms(u.phone, t`Jigi : votre code est ${code}. Il expire dans 10 minutes. Ne le communiquez à personne.`);
}
/** Cinq essais par numéro et par tranche de dix minutes ; un code ne sert qu'une fois. */
export async function checkCode(phone: string, code: string): Promise<string> {
  await rateLimit(`sms-code:${phone}`, 5, MINUTES);
  const u = await db().user.findUnique({ where: { phone } }), k = u && (await db().userToken.findFirst({ where: { userId: u.id, purpose: "SMS", usedAt: null, expiresAt: { gt: new Date() } } }));
  const ok = u && k && k.tokenHash === print(k.id, phone, code.replace(/\D/g, "")) && (await db().userToken.updateMany({ where: { id: k.id, usedAt: null }, data: { usedAt: new Date() } })).count === 1;
  if (!ok) throw new ApiError(422, "code", "Code incorrect ou expiré.");
  return u.id;
}

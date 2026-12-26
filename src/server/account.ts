import "server-only";
import { newToken, sha256 } from "./crypto";
import { db } from "./db";
import { emailEnabled, sendEmail } from "./email";
import { appUrl } from "./env";

async function issue(userId: string, purpose: "VERIFY" | "RESET", hours: number) {
  const token = newToken();
  await db().userToken.create({ data: { userId, purpose, tokenHash: sha256(token), expiresAt: new Date(Date.now() + hours * 3_600_000) } });
  return token;
}
/** Consomme un lien à usage unique ; deux clics simultanés ne passent qu'une fois. */
export async function consumeToken(token: string, purpose: "VERIFY" | "RESET"): Promise<string | null> {
  const tokenHash = sha256(token);
  const { count } = await db().userToken.updateMany({ where: { tokenHash, purpose, usedAt: null, expiresAt: { gt: new Date() } }, data: { usedAt: new Date() } });
  return count ? (await db().userToken.findUniqueOrThrow({ where: { tokenHash } })).userId : null;
}
export async function sendVerification(userId: string, email: string) {
  if (!emailEnabled()) return false;
  return sendEmail({ to: email, subject: "Confirmez votre adresse e-mail", intro: "Bienvenue sur Jigi. Confirmez votre adresse pour pouvoir inviter vos collègues.", button: "Confirmer mon adresse", url: `${appUrl()}/verifier/${await issue(userId, "VERIFY", 48)}`, note: "Lien valable 48 heures." });
}
export async function sendReset(email: string) {
  const u = await db().user.findUnique({ where: { email } });
  if (u) await sendEmail({ to: email, subject: "Réinitialiser votre mot de passe", intro: "Vous avez demandé un nouveau mot de passe Jigi.", button: "Choisir un mot de passe", url: `${appUrl()}/reinitialiser/${await issue(u.id, "RESET", 1)}`, note: "Lien valable une heure. Si vous n'êtes pas à l'origine de cette demande, ignorez ce message." });
}

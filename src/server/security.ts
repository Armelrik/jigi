import "server-only";
import type { User } from "@/generated/prisma/client";
import type { SecurityDto } from "@/lib/types";
import { hashPassword, passwordError, seal, sha256, unseal, verifyPassword } from "./crypto";
import { db } from "./db";
import { ApiError, rateLimit } from "./http";
import type { AppSession } from "./session";
import { cleanCode, matchStep, newRecoveryCodes, newTotpSecret, otpauth } from "./totp";

const appSecret = () => { const s = process.env.APP_SECRET; return s && s.length >= 32 ? s : null; };
const open = (u: Pick<User, "totpSecret">) => { const k = appSecret(), v = k && u.totpSecret ? unseal(u.totpSecret, k, "totp") : null; return typeof v === "string" ? v : null; };

/** Consomme un code d'application ou de secours. Chaque code ne sert qu'une fois, même en parallèle. */
async function useCode(u: User, raw: string): Promise<boolean> {
  const code = cleanCode(raw), secret = open(u);
  const step = secret ? matchStep(secret, code, u.totpLastStep) : null;
  if (step !== null) return (await db().user.updateMany({ where: { id: u.id, totpLastStep: { lt: step } }, data: { totpLastStep: step } })).count === 1;
  if (code.length !== 10) return false;
  const h = sha256(code);
  return (await db().$executeRaw`UPDATE users SET recovery_codes = array_remove(recovery_codes, ${h}) WHERE id = ${u.id}::uuid AND ${h} = ANY(recovery_codes)`) === 1;
}
/** Second facteur à la connexion, après un mot de passe juste. */
export async function requireSecondFactor(u: User, code?: string) {
  if (!u.totpEnabledAt) return;
  if (!code?.trim()) throw new ApiError(401, "mfa_required", "Entrez le code de votre application d'authentification, ou un code de secours.");
  if (!(await useCode(u, code))) throw new ApiError(401, "mfa_invalid", "Code incorrect ou déjà utilisé.");
}
/** Une session ouverte ne suffit pas pour toucher à la sécurité du compte : on redemande le mot de passe. */
async function confirmed(s: AppSession, password: string) {
  await rateLimit(`security:${s.userId}`, 10, 15);
  const u = await db().user.findUniqueOrThrow({ where: { id: s.userId } });
  if (!u.passwordHash) throw new ApiError(409, "no_password", "Vous entrez par Kudi et n'avez pas de mot de passe Jigi. Créez-en un avec « Mot de passe oublié » sur la page de connexion.");
  if (!(await verifyPassword(password, u.passwordHash))) throw new ApiError(422, "credentials", "Mot de passe actuel incorrect.");
  return u;
}

/** Avant un geste irréversible : le mot de passe, ou une connexion par Kudi de moins de quinze minutes s'il n'y en a pas. */
export async function confirmIdentity(s: AppSession, password?: string) {
  const [u, session] = await Promise.all([db().user.findUniqueOrThrow({ where: { id: s.userId } }), db().session.findUniqueOrThrow({ where: { id: s.id } })]);
  if (u.passwordHash) { await confirmed(s, password ?? ""); return; }
  if (Date.now() - session.createdAt.getTime() > 15 * 60_000) throw new ApiError(403, "reauth", "Par sécurité, déconnectez-vous puis revenez depuis Kudi, et recommencez dans les quinze minutes.");
}

export async function securityOf(s: AppSession): Promise<SecurityDto> {
  const [u, sessions] = await Promise.all([db().user.findUniqueOrThrow({ where: { id: s.userId } }), db().session.findMany({ where: { userId: s.userId, revokedAt: null, expiresAt: { gt: new Date() } }, orderBy: { lastSeenAt: "desc" }, take: 30 })]);
  return { hasPassword: !!u.passwordHash, mfa: !!u.totpEnabledAt, mfaAvailable: !!appSecret(), recoveryLeft: u.recoveryCodes.length, sessions: sessions.map((x) => ({ id: x.id, current: x.id === s.id, mobile: x.client === "mobile", agent: x.userAgent, createdAt: x.createdAt.toISOString(), lastSeenAt: x.lastSeenAt.toISOString() })) };
}
/** Ferme une session, ou toutes les autres. Les notifications liées s'arrêtent avec elles. */
export async function revokeSessions(s: AppSession, only?: string) {
  const which = { userId: s.userId, id: only ? { equals: only, not: s.id } : { not: s.id } };
  await db().pushSubscription.deleteMany({ where: { session: which } });
  await db().session.updateMany({ where: { ...which, revokedAt: null }, data: { revokedAt: new Date() } });
}
export async function changePassword(s: AppSession, current: string, next: string) {
  const u = await confirmed(s, current), err = passwordError(next);
  if (err) throw new ApiError(422, "password", err);
  await db().user.update({ where: { id: u.id }, data: { passwordHash: await hashPassword(next) } });
  await revokeSessions(s);
}
export async function startMfa(s: AppSession, password: string) {
  const k = appSecret();
  if (!k) throw new ApiError(503, "unavailable", "La double authentification n'est pas configurée sur ce serveur.");
  const u = await confirmed(s, password);
  if (u.totpEnabledAt) throw new ApiError(409, "enabled", "La double authentification est déjà active.");
  const secret = newTotpSecret();
  await db().user.update({ where: { id: u.id }, data: { totpSecret: seal(secret, k, "totp"), totpLastStep: 0 } });
  return { secret, uri: otpauth(secret, u.email ?? u.phone ?? u.displayName) };
}
export async function confirmMfa(s: AppSession, code: string) {
  await rateLimit(`security:${s.userId}`, 10, 15);
  const u = await db().user.findUniqueOrThrow({ where: { id: s.userId } }), secret = open(u), step = secret && !u.totpEnabledAt ? matchStep(secret, cleanCode(code), u.totpLastStep) : null;
  if (step === null) throw new ApiError(422, "code", "Code incorrect. Vérifiez l'heure de votre téléphone, puis réessayez.");
  const codes = newRecoveryCodes();
  const { count } = await db().user.updateMany({ where: { id: u.id, totpEnabledAt: null, totpSecret: u.totpSecret }, data: { totpEnabledAt: new Date(), totpLastStep: step, recoveryCodes: codes.map((c) => sha256(cleanCode(c))) } });
  if (!count) throw new ApiError(409, "enabled", "La double authentification est déjà active.");
  await revokeSessions(s);
  return { recoveryCodes: codes };
}
export async function disableMfa(s: AppSession, password: string, code: string) {
  const u = await confirmed(s, password);
  if (!u.totpEnabledAt) return;
  if (!(await useCode(u, code))) throw new ApiError(422, "code", "Code incorrect ou déjà utilisé.");
  await db().user.update({ where: { id: u.id }, data: { totpSecret: null, totpEnabledAt: null, totpLastStep: 0, recoveryCodes: [] } });
}

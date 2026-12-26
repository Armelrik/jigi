import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
const A = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567", STEP = 30;
export function base32(b: Uint8Array): string {
  let bits = 0, v = 0, out = "";
  for (const x of b) { v = (v << 8) | x; bits += 8; while (bits >= 5) { out += A[(v >>> (bits - 5)) & 31]; bits -= 5; } v &= (1 << bits) - 1; }
  return bits ? out + A[(v << (5 - bits)) & 31] : out;
}
function unbase32(s: string): Buffer {
  let bits = 0, v = 0; const out: number[] = [];
  for (const c of s) { v = (v << 5) | A.indexOf(c); bits += 5; if (bits >= 8) { out.push((v >>> (bits - 8)) & 255); bits -= 8; v &= (1 << bits) - 1; } }
  return Buffer.from(out);
}
export const newTotpSecret = () => base32(randomBytes(20));
export const stepAt = (now = Date.now()) => Math.floor(now / 1000 / STEP);
/** RFC 6238 : SHA-1, 6 chiffres, 30 secondes, comme toutes les applications d'authentification. */
export function totp(secret: string, step: number): string {
  const counter = Buffer.alloc(8); counter.writeBigUInt64BE(BigInt(step));
  const h = createHmac("sha1", unbase32(secret)).update(counter).digest(), o = h[19]! & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}
/** Période du code accepté (une d'avance ou de retard, pour les horloges décalées), sinon null. Un code déjà passé est refusé. */
export function matchStep(secret: string, code: string, lastStep: number, now = Date.now()): number | null {
  if (!/^\d{6}$/.test(code)) return null;
  for (const s of [0, -1, 1].map((d) => stepAt(now) + d)) if (s > lastStep && timingSafeEqual(Buffer.from(totp(secret, s)), Buffer.from(code))) return s;
  return null;
}
export const otpauth = (secret: string, email: string) => `otpauth://totp/${encodeURIComponent(`Jigi:${email}`)}?secret=${secret}&issuer=Jigi`;
/** Codes de secours : 50 bits chacun, à usage unique. */
export const newRecoveryCodes = () => Array.from({ length: 8 }, () => base32(randomBytes(7)).slice(0, 10).toLowerCase().replace(/^(.{5})/, "$1-"));
export const cleanCode = (c: string) => c.toLowerCase().replace(/[\s-]/g, "");

import { createCipheriv, createDecipheriv, createHash, hkdfSync, randomBytes, scrypt as cb, timingSafeEqual } from "node:crypto";

export const sha256 = (v: string) => createHash("sha256").update(v).digest("hex");
export const newToken = (bytes = 32) => randomBytes(bytes).toString("base64url");

const COST = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const derive = (pw: string, salt: Buffer) => new Promise<Buffer>((ok, ko) => cb(pw.normalize("NFKC"), salt, 64, COST, (e, k) => (e ? ko(e) : ok(k))));

export async function hashPassword(pw: string) {
  const salt = randomBytes(16);
  return `scrypt.${salt.toString("base64url")}.${(await derive(pw, salt)).toString("base64url")}`;
}
/** Même durée que le compte existe ou non : la réponse ne révèle pas les adresses inscrites. */
export async function verifyPassword(pw: string, stored: string | null | undefined) {
  const [, salt, hash] = (stored ?? "").split(".");
  const actual = await derive(pw, salt ? Buffer.from(salt, "base64url") : randomBytes(16));
  if (!hash) return false;
  const expected = Buffer.from(hash, "base64url");
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}
export function passwordError(pw: string): string | null {
  if (pw.length < 12) return "Le mot de passe doit contenir au moins 12 caractères.";
  if (pw.length > 200) return "Le mot de passe est trop long.";
  if (!/[a-z]/.test(pw) || !/[A-Z]/.test(pw) || !/\d/.test(pw)) return "Le mot de passe doit mélanger minuscules, majuscules et chiffres.";
  return null;
}

/** Message chiffré et authentifié (AES-256-GCM) : iv.texte.sceau. `use` sépare les clés par usage ; par défaut, l'échange avec Kudi. */
const key = (secret: string, use: string) => Buffer.from(hkdfSync("sha256", secret, use === "launch-v1" ? "jigi-kudi" : "jigi", use, 32));
export function seal(payload: unknown, secret: string, use = "launch-v1"): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(secret, use), iv);
  const body = Buffer.concat([c.update(JSON.stringify(payload), "utf8"), c.final()]);
  return [iv, body, c.getAuthTag()].map((b) => b.toString("base64url")).join(".");
}
export function unseal(token: string, secret: string, use = "launch-v1"): unknown {
  const [iv, body, tag] = token.split(".").map((p) => Buffer.from(p, "base64url"));
  if (!iv || !body || !tag || iv.length !== 12 || tag.length !== 16) return null;
  try {
    const d = createDecipheriv("aes-256-gcm", key(secret, use), iv);
    d.setAuthTag(tag);
    return JSON.parse(Buffer.concat([d.update(body), d.final()]).toString("utf8"));
  } catch { return null; }
}

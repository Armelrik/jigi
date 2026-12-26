import { describe, expect, it } from "vitest";
import { seal, unseal } from "@/server/crypto";
import { base32, cleanCode, matchStep, newRecoveryCodes, newTotpSecret, otpauth, stepAt, totp } from "@/server/totp";
describe("double authentification", () => {
  const secret = base32(Buffer.from("12345678901234567890"));
  it("suit les vecteurs de la RFC 6238", () => {
    expect(secret).toBe("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ");
    for (const [t, code] of [[59, "287082"], [1111111109, "081804"], [1111111111, "050471"], [1234567890, "005924"], [2000000000, "279037"], [20000000000, "353130"]] as const) expect(totp(secret, stepAt(t * 1000))).toBe(code);
  });
  it("tolère une période d'écart et refuse un code rejoué", () => {
    const now = 1234567890_000, s = stepAt(now);
    expect(matchStep(secret, totp(secret, s - 1), 0, now)).toBe(s - 1); expect(matchStep(secret, totp(secret, s + 1), 0, now)).toBe(s + 1); expect(matchStep(secret, totp(secret, s - 2), 0, now)).toBeNull();
    expect(matchStep(secret, totp(secret, s), s, now)).toBeNull(); expect(matchStep(secret, "abcdef", 0, now)).toBeNull();
  });
  it("produit des secrets et codes de secours distincts", () => {
    const c = newRecoveryCodes(); expect(new Set(c).size).toBe(8); for (const x of c) { expect(x).toMatch(/^[a-z2-7]{5}-[a-z2-7]{5}$/); expect(cleanCode(` ${x.toUpperCase()} `)).toBe(x.replace("-", "")); }
    expect(newTotpSecret()).toMatch(/^[A-Z2-7]{32}$/); expect(otpauth("ABC", "a+b@exemple.test")).toBe("otpauth://totp/Jigi%3Aa%2Bb%40exemple.test?secret=ABC&issuer=Jigi");
  });
  it("sépare les clés par usage", () => { const k = "k".repeat(40), v = seal("x", k, "totp"); expect(unseal(v, k, "totp")).toBe("x"); expect(unseal(v, k)).toBeNull(); });
});

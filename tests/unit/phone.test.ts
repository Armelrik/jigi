import { describe, expect, it } from "vitest";
import { COUNTRIES, formatPhone, guessCountry, looksLikePhone, normalizePhone, toLogin } from "@/domain/phone";
describe("numéros de téléphone", () => {
  it("donne une seule forme à toutes les écritures d'un même numéro", () => {
    for (const v of ["70 12 34 56", "70123456", "70-12-34-56", "+226 70 12 34 56", "00226 70123456", "226 70 12 34 56"]) expect(normalizePhone(v, "BF")).toBe("+22670123456");
    for (const v of ["06 12 34 56 78", "612345678", "+33 (0)6 12 34 56 78", "+33612345678"]) expect(normalizePhone(v, "FR")).toBe("+33612345678");
    expect(normalizePhone("07 01 02 03 04", "CI")).toBe("+2250701020304"); // le zéro ivoirien fait partie du numéro
    expect(normalizePhone("97 12 34 56", "BJ")).toBe("+2290197123456"); expect(normalizePhone("0801 234 5678", "NG")).toBe("+2348012345678");
  });
  it("suit l'indicatif saisi plutôt que le pays choisi", () => { expect(normalizePhone("+22370123456", "BF")).toBe("+22370123456"); expect(normalizePhone("+4915112345678", "BF")).toBe("+4915112345678"); });
  it("refuse ce qui n'est pas un numéro", () => { for (const v of ["7012345", "701234567", "+226701", "abc", "70 12 34 5a", "", "+0123456789"]) expect(normalizePhone(v, "BF")).toBeNull(); expect(normalizePhone("70123456")).toBeNull(); });
  it("distingue un numéro d'une adresse", () => { expect(looksLikePhone("70 1")).toBe(true); expect(looksLikePhone("7")).toBe(false); expect(looksLikePhone("70awa@exemple.test")).toBe(false); expect(toLogin(" awa@exemple.test ", "BF")).toBe("awa@exemple.test"); expect(toLogin("70123456", "BF")).toBe("+22670123456"); });
  it("affiche le numéro par groupes, et le relit", () => { expect(formatPhone("+22670123456")).toBe("+226 70 12 34 56"); expect(formatPhone("+221771234567")).toBe("+221 77 123 45 67"); for (const c of COUNTRIES) { const p = `+${c.dial}${"9".repeat(c.len[0]!)}`; expect(normalizePhone(formatPhone(p))).toBe(p); } });
  it("devine le pays d'après le fuseau", () => { expect(guessCountry("Africa/Dakar")).toBe("SN"); expect(guessCountry("Asia/Tokyo")).toBe("BF"); });
});

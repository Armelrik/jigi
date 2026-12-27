import { describe, expect, it } from "vitest";
import { addDays, addMonths, amounts, monthlyPrice, nextPeriod, remindersDue, renewalDue } from "@/domain/billing";
describe("facturation", () => {
  it("compte 30 000 FCFA pour 10 utilisateurs, puis 2 500 par utilisateur en plus", () => { expect([1, 10, 11, 15, 40].map(monthlyPrice)).toEqual([30_000, 30_000, 32_500, 42_500, 105_000]); });
  it("ajoute la taxe à l'entier le plus proche", () => { expect(amounts(11, 3, 18)).toEqual({ monthly: 32_500, net: 97_500, tax: 17_550, total: 115_050 }); expect(amounts(10, 1, 0).total).toBe(30_000); });
  it("garde une date réelle en fin de mois", () => { expect([addMonths("2027-01-31", 1), addMonths("2028-01-31", 1), addMonths("2027-12-15", 1), addMonths("2027-08-31", 6), addDays("2027-12-31", 1)]).toEqual(["2027-02-28", "2028-02-29", "2028-01-15", "2028-02-29", "2028-01-01"]); });
  it("enchaîne les périodes sans trou ni double facture", () => {
    expect(nextPeriod(null, "2027-01-10", 1)).toEqual({ start: "2027-01-10", end: "2027-02-10", dueOn: "2027-01-17" });
    expect(nextPeriod("2027-02-10", "2027-01-31", 1)).toEqual({ start: "2027-02-10", end: "2027-03-10", dueOn: "2027-02-10" });
    expect(nextPeriod("2027-02-10", "2027-05-01", 3).start).toBe("2027-05-01");
  });
  it("prépare le renouvellement 10 jours avant et relance deux fois", () => {
    expect([renewalDue(null, "2027-01-31"), renewalDue("2027-02-10", "2027-01-30"), renewalDue("2027-02-10", "2027-01-31")]).toEqual([false, false, true]);
    expect(["2027-01-16", "2027-01-17", "2027-01-23", "2027-01-24"].map((d) => remindersDue("2027-01-17", d))).toEqual([0, 1, 1, 2]);
  });
});

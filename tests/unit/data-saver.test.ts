import { expect, test } from "vitest";
import { addUsage, capStep, fit } from "@/domain/data-saver";
test("compteur mensuel remis à zéro au changement de mois", () => {
  const u = addUsage(null, 5, new Date(2027, 0, 31)); expect(u).toEqual({ month: "2027-01", mb: 5 });
  expect(addUsage(u, 2, new Date(2027, 0, 31)).mb).toBe(7); expect(addUsage(u, 2, new Date(2027, 1, 1))).toEqual({ month: "2027-02", mb: 2 });
});
test("plafond : vidéo réduite à 75 %, voix seule au plafond, rien sans plafond", () => { expect([capStep(74, 100), capStep(75, 100), capStep(100, 100), capStep(9999, 0)]).toEqual(["none", "eco", "audio", "none"]); });
test("photo réduite sans jamais être agrandie ni déformée", () => { expect(fit(4000, 3000, 1600)).toEqual({ w: 1600, h: 1200 }); expect(fit(800, 600, 1600)).toEqual({ w: 800, h: 600 }); expect(fit(1, 9000, 1600)).toEqual({ w: 1, h: 1600 }); });

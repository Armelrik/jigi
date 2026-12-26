import { describe, expect, it } from "vitest";
import { addMonths, dayKey, occurrences, monthGrid, weekGrid } from "@/domain/calendar";
import { canAnswer, localDay, recapText, weekday, zonedInstant } from "@/domain/daily";
import { Day, DailySettings } from "@/lib/schemas";

describe("Daily", () => {
  it("place l'échéance au bon instant, été, hiver et sans changement d'heure", () => {
    expect(zonedInstant("2027-01-15", "10:00", "Europe/Paris").toISOString()).toBe("2027-01-15T09:00:00.000Z");
    expect(zonedInstant("2027-07-15", "10:00", "Europe/Paris").toISOString()).toBe("2027-07-15T08:00:00.000Z");
    expect(zonedInstant("2027-03-28", "10:00", "Europe/Paris").toISOString()).toBe("2027-03-28T08:00:00.000Z");
    expect(zonedInstant("2027-07-15", "10:00", "Africa/Ouagadougou").toISOString()).toBe("2027-07-15T10:00:00.000Z");
    expect(zonedInstant("2027-07-15", "00:30", "Pacific/Auckland").toISOString()).toBe("2027-07-14T12:30:00.000Z");
  });
  it("change de jour selon le fuseau de l'équipe", () => {
    const at = new Date("2027-01-15T23:30:00Z");
    expect(localDay(at, "Africa/Ouagadougou")).toBe("2027-01-15"); expect(localDay(at, "Europe/Paris")).toBe("2027-01-16");
    expect(weekday("2027-01-17")).toBe(7); expect(weekday("2027-01-18")).toBe(1);
  });
  it("accepte une première réponse en retard, mais plus de correction", () => {
    const dueAt = new Date("2027-01-15T09:00:00Z"), before = new Date("2027-01-15T08:00:00Z"), after = new Date("2027-01-15T12:00:00Z");
    expect(canAnswer({ isToday: true, dueAt, answered: true }, before)).toBe(true); expect(canAnswer({ isToday: true, dueAt, answered: false }, after)).toBe(true);
    expect(canAnswer({ isToday: true, dueAt, answered: true }, after)).toBe(false); expect(canAnswer({ isToday: false, dueAt, answered: false }, after)).toBe(false);
  });
  it("récapitule toutes les réponses, les absents et les silences", () => {
    const t = recapText("Daily", ["Hier ?", "Blocages ?"], [{ name: "Awa", absent: false, answers: ["Démo\nlivrée", ""] }, { name: "Moussa", absent: true, answers: [] }], ["Fatou"]);
    expect(t).toBe("Daily\n\nHier ?\n• Awa : Démo / livrée\n\nAbsents : Moussa\n\nSans réponse : Fatou");
    expect(recapText("D", ["Q", "R"], [{ name: "Awa", absent: false, answers: ["", "Oui"], voices: [{}, {}] }], [])).toBe("D\n\nQ\n• Awa : (réponse vocale)\n\nR\n• Awa : Oui (réponse vocale)");
    expect(recapText("D", ["Q"], [{ name: "A", absent: false, answers: ["x".repeat(9000)] }], []).length).toBe(7500);
  });
  it("refuse dates et réglages impossibles", () => {
    expect(Day.safeParse("2027-02-30").success).toBe(false); expect(Day.safeParse("2028-02-29").success).toBe(true); expect(Day.safeParse("2027-13-01").success).toBe(false);
    const ok = { days: [5, 1, 1], dueTime: "09:30", timezone: "Africa/Ouagadougou", questions: ["Q"] };
    expect(DailySettings.parse(ok).days).toEqual([1, 5]); expect(DailySettings.safeParse({ ...ok, timezone: "Mars/Base" }).success).toBe(false); expect(DailySettings.safeParse({ ...ok, dueTime: "24:00" }).success).toBe(false); expect(DailySettings.safeParse({ ...ok, days: [8] }).success).toBe(false);
  });
});
describe("agenda", () => {
  it("affiche des semaines complètes, du lundi au dimanche", () => {
    const g = monthGrid(new Date(2027, 2, 15)); expect(g.length % 7).toBe(0); expect(dayKey(g[0]!)).toBe("2027-03-01"); expect(dayKey(g.at(-1)!)).toBe("2027-04-04"); expect(new Set(g.map(dayKey)).size).toBe(g.length);
    expect(monthGrid(new Date(2027, 1, 1)).length).toBe(28); expect(weekGrid(new Date(2027, 0, 17)).map(dayKey)[0]).toBe("2027-01-11");
  });
  it("change de mois sans déborder", () => { expect(dayKey(addMonths(new Date(2027, 0, 31), 1))).toBe("2027-02-28"); expect(dayKey(addMonths(new Date(2027, 0, 15), -1))).toBe("2026-12-15"); });
  it("répète une réunion à la même heure locale, changement d'heure et week-ends compris", () => {
    const iso = (d: Date[]) => d.map((x) => x.toISOString().slice(0, 16));
    expect(iso(occurrences(new Date("2027-03-22T09:00:00Z"), "WEEKLY", 3, "Europe/Paris"))).toEqual(["2027-03-22T09:00", "2027-03-29T08:00", "2027-04-05T08:00"]);
    expect(iso(occurrences(new Date("2027-01-14T10:00:00Z"), "WORKDAYS", 4, "Africa/Ouagadougou"))).toEqual(["2027-01-14T10:00", "2027-01-15T10:00", "2027-01-18T10:00", "2027-01-19T10:00"]);
    expect(iso(occurrences(new Date("2027-01-14T10:00:00Z"), "BIWEEKLY", 2, "UTC"))[1]).toBe("2027-01-28T10:00"); expect(occurrences(new Date(), "WEEKLY", 500, "UTC").length).toBe(26);
  });
});

import { describe, expect, it } from "vitest";
import { mapUrl, period, takenAt, tidy } from "@/domain/report";
const now = new Date(2026, 11, 29, 15, 30);
describe("rapports de terrain", () => {
  it("arrondit la position au mètre", () => { expect(tidy({ latitude: 12.371428571, longitude: -1.519660123, accuracy: 7.6 })).toEqual({ latitude: 12.37143, longitude: -1.51966, accuracy: 8 }); expect(tidy({ latitude: 0, longitude: 0, accuracy: null }).accuracy).toBeNull(); expect(mapUrl({ latitude: 12.3, longitude: -1.5 })).toContain("mlat=12.3&mlon=-1.5"); });
  it("n'accepte ni le futur ni plus de sept jours", () => { const h = (n: number) => new Date(now.getTime() + n * 3_600_000); expect(takenAt(h(-20), now)).toEqual(h(-20)); for (const d of [h(1), h(-24 * 8), undefined]) expect(takenAt(d, now)).toBe(now); });
  it("borne un jour précis et les derniers jours", () => { expect(period("2026-12-28", now)).toEqual({ from: new Date(2026, 11, 28), to: new Date(2026, 11, 29) }); expect(period("1", now)).toEqual({ from: new Date(2026, 11, 29) }); expect(period("7", now)).toEqual({ from: new Date(2026, 11, 23) }); expect(period("", now)).toEqual({}); });
});

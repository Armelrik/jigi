import { describe, expect, it } from "vitest";
import { countryOf, isBot, normalizeView, sourceOf } from "@/domain/audience";

describe("audience des pages publiques", () => {
  it("ne compte que les pages publiques, normalisées", () => {
    expect(normalizeView({ path: "/Presentation/?utm_source=x#prix", width: 390, lang: "en", first: true })).toEqual({ path: "/presentation", source: "Direct", device: "mobile", lang: "en", visit: true });
    expect(normalizeView({ path: "/offre", width: 900 })).toMatchObject({ device: "tablette", lang: "fr", visit: false });
    for (const path of ["/messages", "/console", "/r/abc", "/", "/<x>", 42]) expect(normalizeView({ path })).toBeNull();
  });
  it("provenance : campagne, Kudi, moteurs et réseaux, site référent, direct", () => {
    expect(sourceOf("https://erpkudi.com/modules", "")).toBe("Kudi (erpkudi.com)");
    expect(sourceOf("https://app.erpkudi.com/x", "")).toBe("Kudi (erpkudi.com)");
    expect(sourceOf("https://jigi.erpkudi.com/offre", "")).toBe("Direct");
    expect(sourceOf("https://www.linkedin.com/feed", "")).toBe("LinkedIn");
    expect(sourceOf("https://www.exemple.tg/x", "")).toBe("exemple.tg");
    expect(sourceOf("pas une adresse", "")).toBe("Direct");
    expect(sourceOf("https://www.google.com", "Salon 2027!")).toBe("campagne:salon2027");
  });
  it("robots écartés, pays réduit à son code", () => {
    expect(isBot("Mozilla/5.0 (compatible; bingbot/2.0)")).toBe(true);
    expect(isBot(undefined)).toBe(true);
    expect(isBot("Mozilla/5.0 (Linux; Android 14) Chrome/131 Mobile Safari/537.36")).toBe(false);
    expect([countryOf("BF"), countryOf("bf"), countryOf(null)]).toEqual(["BF", "--", "--"]);
  });
});

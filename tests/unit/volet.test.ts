import { describe, expect, it } from "vitest";
import { voletPath } from "@/domain/volet";
describe("volet affiché dans Kudi", () => {
  const id = "0b8a6d0e-3a53-4d5c-9a3e-0f3b0a1f2c3d";
  it("n'accepte que ses propres pages", () => {
    for (const p of ["/volet", "/volet/reunions", `/volet/messages/${id}`, "/volet/partager?texte=Facture"]) expect(voletPath(p)).toBe(p);
    for (const p of [null, "", "/", "/messages", "//mechant.test/volet", "https://mechant.test/volet", "/volet/../parametres", "/volet@mechant.test", "/voleter", "/volet/messages/abc", "/volet\\mechant"]) expect(voletPath(p), String(p)).toBeNull();
  });
  it("ne garde que le texte et le titre, raccourcis", () => {
    expect(voletPath("/volet/reunions?titre=R%C3%A9union&autre=1")).toBe("/volet/reunions?titre=R%C3%A9union");
    expect(voletPath(`/volet/partager?texte=${"a".repeat(900)}`)).toHaveLength("/volet/partager?texte=".length + 600);
  });
});

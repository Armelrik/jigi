import { describe, expect, it } from "vitest";
import { decideJoin, overtime, tooEarly, type JoinFacts } from "@/domain/meeting";
import { billedMinutes, memberLimit, planFromKudi, quotaLevel } from "@/domain/plans";
import { assignableRoles, canManageMember } from "@/domain/roles";
import { channelSlug, initials, mentionedIds, messageParts, plainText } from "@/domain/text";
import { meetingIcs } from "@/domain/ics";
import { hashPassword, passwordError, seal, unseal, verifyPassword } from "@/server/crypto";
import { presenceOf } from "@/server/people";

const base: JoinFacts = { state: "LIVE", locked: false, lobby: true, member: null, previous: null };
describe("entrée en réunion", () => {
  it.each<[string, Partial<JoinFacts>, string]>([
    ["invité externe : salle d'attente", {}, "lobby"], ["invité externe sans salle d'attente", { lobby: false }, "direct"], ["invité déjà admis", { previous: "ADMITTED" }, "direct"], ["invité admis avant le verrouillage", { previous: "ADMITTED", locked: true }, "direct"],
    ["verrouillée", { locked: true, lobby: false }, "refused"], ["exclu, même sans salle d'attente", { previous: "REMOVED", lobby: false }, "refused"], ["refusé", { previous: "DENIED" }, "refused"],
    ["collègue convié", { member: { isHost: false, isInvited: true } }, "direct"], ["collègue non convié, salle d'attente désactivée", { lobby: false, member: { isHost: false, isInvited: false } }, "lobby"], ["collègue convié puis exclu", { previous: "REMOVED", member: { isHost: false, isInvited: true } }, "refused"],
    ["hôte, salle verrouillée", { locked: true, member: { isHost: true, isInvited: false } }, "host"], ["hôte, réunion terminée", { state: "ENDED", member: { isHost: true, isInvited: false } }, "refused"], ["annulée", { state: "CANCELED", previous: "ADMITTED" }, "refused"],
  ])("%s", (_n, f, expected) => expect(decideJoin({ ...base, ...f })).toBe(expected));
  it("ouvre 15 minutes avant et coupe à la durée de l'offre", () => {
    const t = new Date("2027-01-04T10:00:00Z");
    expect(tooEarly(t, new Date("2027-01-04T09:44:00Z"))).toBe(true); expect(tooEarly(t, new Date("2027-01-04T09:45:00Z"))).toBe(false);
    expect(overtime(t, 40, new Date("2027-01-04T10:39:59Z"))).toBe(false); expect(overtime(t, 40, new Date("2027-01-04T10:40:00Z"))).toBe(true); expect(overtime(null, 40, t)).toBe(false);
  });
});
describe("offres", () => {
  it("suit l'offre Kudi", () => { expect(planFromKudi("STARTER", false)).toBe("FREE"); expect(planFromKudi("BUSINESS", false)).toBe("FREE"); expect(planFromKudi("AGENCY", true)).toBe("TEAM"); expect(planFromKudi("PREMIUM", false)).toBe("BUSINESS"); expect(planFromKudi("ENTERPRISE", false)).toBe("ENTERPRISE"); });
  it("limites et seuils", () => { expect(memberLimit("FREE", null)).toBe(5); expect(memberLimit("FREE", 15)).toBe(15); expect(memberLimit("ENTERPRISE", null)).toBeNull(); expect([69, 70, 90, 100].map((n) => quotaLevel(n, 100))).toEqual(["ok", "notice", "warning", "reached"]); expect(quotaLevel(9e9, null)).toBe("ok"); });
  it("toute minute entamée compte", () => { const a = new Date(0); expect(billedMinutes(a, new Date(5_000))).toBe(1); expect(billedMinutes(a, new Date(60_000))).toBe(1); expect(billedMinutes(a, new Date(61_000))).toBe(2); expect(billedMinutes(new Date(9_000), a)).toBe(1); });
});
describe("rôles", () => {
  it("nul ne touche au propriétaire, un administrateur ne touche pas à ses pairs", () => { expect(canManageMember("OWNER", "ADMIN")).toBe(true); expect(canManageMember("ADMIN", "ADMIN")).toBe(false); expect(canManageMember("ADMIN", "OWNER")).toBe(false); expect(canManageMember("MANAGER", "MEMBER")).toBe(false); expect(assignableRoles("ADMIN")).not.toContain("ADMIN"); });
});
describe("texte", () => {
  const id = "11111111-1111-4111-8111-111111111111";
  it("mentions, liens et texte", () => {
    const b = `Bonjour @[Awa Koné](${id}) voir https://exemple.org/a?b=1 javascript:alert(1)`;
    expect(mentionedIds(b + b)).toEqual([id]); expect(plainText(b)).toContain("@Awa Koné voir");
    expect(messageParts(b).map((p) => p.type)).toEqual(["text", "mention", "text", "link", "text"]);
  });
  it("noms", () => { expect(channelSlug("  Projet Été 2027 ! ")).toBe("projet-ete-2027"); expect(initials("Awa Koné")).toBe("AK"); expect(initials("Awa")).toBe("A"); expect(initials("Awa (direction)")).toBe("A"); expect(initials("Awa Koné, SONABEL")).toBe("AS"); expect(initials("…")).toBe("?"); });
});
it("ICS : heure UTC, échappement, lignes de 75 octets", () => {
  const ics = meetingIcs({ id: "x", title: "Point; équipe, été", description: "é".repeat(90), startAt: new Date("2027-01-04T10:00:00Z"), durationMin: 45, url: "https://j/r/a", canceled: false }, new Date("2027-01-01T00:00:00Z"));
  expect(ics).toContain("DTSTART:20270104T100000Z\r\nDTEND:20270104T104500Z"); expect(ics).toContain("SUMMARY:Point\\; équipe\\, été"); expect(ics.split("\r\n").every((l) => Buffer.byteLength(l) <= 75)).toBe(true);
});
it("présence", () => { const now = Date.now(); expect(presenceOf({ presence: "DND", lastSeenAt: new Date(now) }, now)).toBe("dnd"); expect(presenceOf({ presence: "BUSY", lastSeenAt: new Date(now - 200_000) }, now)).toBe("offline"); });
it("mots de passe et laissez-passer Kudi", async () => {
  const h = await hashPassword("Bonjour-Jigi-2027"); expect(await verifyPassword("Bonjour-Jigi-2027", h)).toBe(true); expect(await verifyPassword("autre", h)).toBe(false); expect(await verifyPassword("x", null)).toBe(false);
  expect(passwordError("court1A")).toBeTruthy(); expect(passwordError("Bonjour-Jigi-2027")).toBeNull();
  const t = seal({ a: 1 }, "s".repeat(32)); expect(unseal(t, "s".repeat(32))).toEqual({ a: 1 }); expect(unseal(t, "t".repeat(32))).toBeNull(); expect(unseal(t.slice(0, -2) + "AA", "s".repeat(32))).toBeNull(); expect(unseal("n'importe quoi", "s")).toBeNull();
});

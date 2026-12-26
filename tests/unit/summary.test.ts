import { describe, expect, it } from "vitest";
import { readSummary, summaryInput } from "@/domain/daily-summary";
import { cleanMime, isAudio } from "@/domain/files";
const people = [{ name: "Awa Koné", absent: false, answers: ["J'attends Moussa", "Appel avec Fatou Diallo"] }, { name: "Moussa Traoré", absent: false, answers: ["Livré l'API, moussaka à midi", ""] }, { name: "Paul Ba", absent: true, answers: [] }];
describe("synthèse du Daily", () => {
  it("n'envoie aucun nom de membre", () => {
    const t = summaryInput(["Q1", "Q2"], people, ["Awa Koné", "Moussa Traoré", "Paul Ba", "Fatou Diallo"]);
    expect(t).not.toMatch(/Awa|Koné|Moussa\b|Traoré|Fatou|Diallo|Paul/); expect(t).toContain("J'attends Personne 2"); expect(t).toContain("Appel avec un collègue"); expect(t).toContain("moussaka"); expect(JSON.parse(t)[2]).toEqual({ personne: 3, absente: true });
  });
  it("écarte ce qui n'a pas de source et rétablit les noms", () => {
    const r = readSummary({ facts: [{ text: "API  livrée", sources: [2, 2] }, { text: "Inventé", sources: [] }, { text: "Hors liste", sources: [9] }], blockers: [], dependencies: [{ text: "Accès que doit donner Personne 2", sources: [1] }], actions: [{ title: "Donner l'accès", assignee: 2, sources: [1] }, { title: "Sans source", assignee: null, sources: [] }, { title: "Autre", assignee: 42, sources: [1] }] }, "Daily", ["Awa Koné", "Moussa Traoré"], ["Fatou"], ["Paul Ba"])!;
    expect(r.text).toBe("Daily\n\nAvancées\n• API livrée (Moussa Traoré)\n\nEn attente de quelqu'un\n• Accès que doit donner Moussa Traoré (Awa Koné)\n\nAbsents : Paul Ba\n\nSans réponse : Fatou");
    expect(r.actions).toEqual([{ title: "Donner l'accès", assignee: "Moussa Traoré" }, { title: "Autre", assignee: null }]);
  });
  it("refuse une réponse inutilisable", () => { for (const x of [null, "texte", {}, { facts: [], blockers: [], dependencies: [] }]) expect(readSummary(x, "", [], [], [])).toBeNull(); });
  it("reconnaît les sons", () => { expect(isAudio(cleanMime("audio/MP4"))).toBe(true); expect(isAudio("audio/webm")).toBe(true); expect(isAudio("audio/evil+xml")).toBe(false); });
});

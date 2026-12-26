import { describe, expect, it } from "vitest";
import { batch, clock, mergeMinutes, paragraphs, readMinutes, transcriptText } from "@/domain/minutes";
const seg = (start: number, end: number, text: string, more = {}) => ({ start, end, text, ...more });
describe("transcription", () => {
  it("regroupe, replace dans la réunion, et écarte silences et textes inventés", () => {
    const r = paragraphs({ segments: [seg(0, 4, " Bonjour à tous."), seg(4, 9, "On commence."), seg(20, 24, "Le budget."), seg(24, 30, "..."), seg(30, 34, "Sous-titrage ST' 501"), seg(34, 40, "bruit", { no_speech_prob: 0.9, avg_logprob: -1.2 })] }, 600_000);
    expect(r).toEqual([{ s: 600_000, e: 609_000, t: "Bonjour à tous. On commence." }, { s: 620_000, e: 624_000, t: "Le budget." }]);
    expect(paragraphs({ segments: Array.from({ length: 20 }, (_, i) => seg(i * 5, i * 5 + 5, `Phrase ${i}.`)) }, 0).every((x) => x.e - x.s <= 30_000)).toBe(true);
    expect(paragraphs(null, 0)).toEqual([]);
  });
  it("affiche les horaires", () => { expect([clock(0), clock(65_000), clock(3_723_000)]).toEqual(["0:00", "1:05", "1:02:03"]); expect(transcriptText(["Comité"], [{ s: 65_000, e: 1, t: "Oui." }])).toBe("Comité\n\n[1:05] Oui.\n"); });
  it("découpe sans rien perdre, même un paragraphe trop long", () => {
    const l = [10, 9000, 3000, 20_000, 5].map((n) => ({ s: 0, e: 0, t: "a".repeat(n) })), cuts: number[] = []; for (let i = 0; i < l.length; ) { const n = batch(l, i); cuts.push(n); i += n; }
    expect(cuts).toEqual([2, 1, 1, 1]);
  });
});
describe("compte rendu", () => {
  const list = [{ s: 0, e: 1, t: "a" }, { s: 30_000, e: 1, t: "b" }], ok = { summary: [], decisions: [], questions: [], actions: [] };
  it("écarte ce qui n'a pas de source réelle", () => expect(readMinutes({ ...ok, decisions: [{ text: "Vrai", sources: [2, 1] }, { text: "Inventé", sources: [9] }, { text: "Sans source", sources: [] }, { text: " ", sources: [1] }] }, list)?.decisions).toEqual([{ text: "Vrai", at: 0 }]));
  it("refuse une réponse incomplète", () => { expect(readMinutes({ summary: [] }, list)).toBeNull(); expect(readMinutes(null, list)).toBeNull(); });
  it("ajoute les parties dans l'ordre", () => { const p = (t: string) => ({ ...ok, summary: [{ text: t, at: 0 }] }); expect(mergeMinutes(p("1"), p("2")).summary.map((x) => x.text)).toEqual(["1", "2"]); });
});

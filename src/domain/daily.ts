export const DEFAULT_QUESTIONS = ["Qu'ai-je accompli hier ?", "Que vais-je faire aujourd'hui ?", "Quels sont mes blocages ?"];
export const WEEKDAYS = ["lun.", "mar.", "mer.", "jeu.", "ven.", "sam.", "dim."];

const parts = (at: Date, timeZone: string) => Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).formatToParts(at).map((p) => [p.type, p.value])) as Record<string, string>;
/** Date du calendrier (AAAA-MM-JJ) dans un fuseau. */
export function localDay(at: Date, timeZone: string): string { const p = parts(at, timeZone); return `${p.year}-${p.month}-${p.day}`; }
/** Jour de la semaine d'une date : 1 = lundi … 7 = dimanche. */
export const weekday = (day: string) => new Date(`${day}T00:00:00Z`).getUTCDay() || 7;
/** Instant correspondant à une heure locale, changement d'heure compris. */
export function zonedInstant(day: string, time: string, timeZone: string): Date {
  const wanted = Date.parse(`${day}T${time}:00Z`);
  let at = wanted;
  for (let i = 0; i < 2; i++) { const p = parts(new Date(at), timeZone); at += wanted - Date.parse(`${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}Z`); }
  return new Date(at);
}

/** Avant l'échéance on répond et on corrige ; ensuite, une première réponse reste acceptée jusqu'au soir. */
export function canAnswer(p: { isToday: boolean; dueAt: Date; answered: boolean }, now = new Date()): boolean {
  return p.isToday && (now < p.dueAt || !p.answered);
}

export interface Contribution { name: string; absent: boolean; answers: string[]; voices?: unknown[] }
/** Récapitulatif fidèle, question par question, à relire avant publication. */
export function recapText(title: string, questions: string[], list: Contribution[], missing: string[], t: (s: string) => string = (s) => s, max = 7500): string {
  const here = list.filter((r) => !r.absent), away = list.filter((r) => r.absent).map((r) => r.name);
  const blocks = questions.map((q, i) => { const lines = here.filter((r) => r.answers[i] || r.voices?.[i]).map((r) => `• ${r.name} : ${[(r.answers[i] ?? "").replace(/\s*\n\s*/g, " / "), r.voices?.[i] ? t("(réponse vocale)") : ""].filter(Boolean).join(" ")}`); return lines.length ? `${q}\n${lines.join("\n")}` : ""; }).filter(Boolean);
  const text = [title, ...blocks, away.length ? `${t("Absents :")} ${away.join(", ")}` : "", missing.length ? `${t("Sans réponse :")} ${missing.join(", ")}` : ""].filter(Boolean).join("\n\n");
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

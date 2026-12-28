/** Économie de données, réglée et comptée sur chaque appareil. */
export interface Saver { on: boolean | null; light: boolean; cap: number }
export const DEFAULT_SAVER: Saver = { on: null, light: true, cap: 0 };
export const CAPS = [0, 50, 100, 200, 500, 1000];
export interface Usage { month: string; mb: number }
export const monthOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
/** Le compteur repart de zéro chaque mois. */
export const addUsage = (u: Usage | null, mb: number, now: Date): Usage => (u?.month === monthOf(now) ? { month: u.month, mb: u.mb + mb } : { month: monthOf(now), mb });
/** À 75 % du plafond la vidéo est réduite, au plafond il ne reste que la voix. */
export const capStep = (mb: number, cap: number): "none" | "eco" | "audio" => (!cap ? "none" : mb >= cap ? "audio" : mb >= cap * 0.75 ? "eco" : "none");
/** Taille après réduction, plus grand côté ramené à `max`. */
export const fit = (w: number, h: number, max: number) => { const r = Math.min(1, max / Math.max(w, h)); return { w: Math.max(1, Math.round(w * r)), h: Math.max(1, Math.round(h * r)) }; };

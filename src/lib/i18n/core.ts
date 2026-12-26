export type Lang = "fr" | "en";
export const LANGS: Record<Lang, string> = { fr: "Français", en: "English" };
export const LANG_COOKIE = "jigi-langue";
export const toLang = (v: unknown): Lang => (v === "en" ? "en" : "fr");
export const localeOf = (l: Lang) => (l === "en" ? "en-GB" : "fr-FR");
export type Dict = Record<string, string>;
export type T = (s: string | TemplateStringsArray, ...args: unknown[]) => string;
const own = (d: Dict, k: string) => (Object.hasOwn(d, k) ? d[k] : undefined);

/** Traduit un texte du code : t("Envoyer") ou t`Retirer ${nom}`. Sans traduction, le français s'affiche. */
export function translate(dict: Dict | undefined, s: string | TemplateStringsArray, args: unknown[]): string {
  const key = typeof s === "string" ? s : s.reduce((a, p, i) => `${a}{${i - 1}}${p}`);
  return ((dict && own(dict, key)) ?? key).replace(/\{(\d)\}/g, (all, i: string) => (Number(i) in args ? String(args[Number(i)]) : all));
}
/** Traduit un message déjà composé en français (erreurs du serveur), valeurs comprises. */
export function translateMessage(dict: Dict | undefined, text: string): string {
  if (!dict) return text;
  const exact = own(dict, text); if (exact) return exact;
  for (const [key, value] of Object.entries(dict)) {
    if (!key.includes("{0}") || !/[.?!]$/.test(key)) continue;
    const m = new RegExp(`^${key.split(/\{\d\}/).map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("(.+)")}$`).exec(text);
    if (m) return value.replace(/\{(\d)\}/g, (_, i: string) => own(dict, m[Number(i) + 1]!) ?? m[Number(i) + 1]!);
  }
  return text;
}

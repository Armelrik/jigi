import { localeOf, toLang, translate, type Lang, type T } from "../../src/lib/i18n/core";
import { EN } from "../../src/lib/i18n/en";
import { fileSize } from "../../src/domain/files";

/** Langue du téléphone avant la connexion, puis celle du compte. Un changement remonte tout l'écran (voir app/_layout). */
let now: Lang = toLang(Intl.DateTimeFormat().resolvedOptions().locale.slice(0, 2).toLowerCase());
export const lang = () => now;
export const setLang = (l: string) => { now = toLang(l); };
export const locale = () => localeOf(now);
export const t: T = (s, ...args) => translate(now === "en" ? EN : undefined, s, args);
export const size = (n: number) => fileSize(n, now);
export const offlineText = () => t("Hors connexion. Vous lisez ce qui est enregistré sur ce téléphone.");

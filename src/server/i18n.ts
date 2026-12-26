import "server-only";
import { cookies } from "next/headers";
import { EN } from "@/lib/i18n/en";
import { LANG_COOKIE, localeOf, toLang, translate, translateMessage, type Lang, type T } from "@/lib/i18n/core";

(globalThis as { JIGI_EN?: typeof EN }).JIGI_EN = EN; // lu par le rendu serveur des composants
const dict = (l: Lang) => (l === "en" ? EN : undefined);
export const translator = (l: Lang | string) => { const L = toLang(l), t: T = (s, ...a) => translate(dict(L), s, a); return { t, lang: L, locale: localeOf(L), say: (m: string) => translateMessage(dict(L), m) }; };
/** Langue de la page : celle du compte, recopiée dans un témoin de connexion, ou celle choisie à l'accueil. */
export const pageLang = async (): Promise<Lang> => toLang((await cookies()).get(LANG_COOKIE)?.value);
export const i18n = async () => translator(await pageLang());
export const pageTitle = (title: string) => async () => ({ title: (await i18n()).t(title) });
export async function rememberLang(l: string) { (await cookies()).set(LANG_COOKIE, toLang(l), { path: "/", sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: 365 * 86_400 }); }

"use client";
import { createContext, use } from "react";
import { fileSize } from "@/domain/files";
import { localeOf, toLang, translate, type Dict, type Lang, type T } from "./core";

const Current = createContext<Lang>("fr");
export const LangProvider = ({ lang, children }: { lang: Lang; children: React.ReactNode }) => <Current value={lang}>{children}</Current>;
/** Le dictionnaire n'est chargé (par /langue/en) que par les pages en anglais : rien de plus à télécharger en français. */
const dict = () => (globalThis as { JIGI_EN?: Dict }).JIGI_EN;
/**
 * Langue de la page. Dans le navigateur, elle ne change qu'au rechargement ; pendant le rendu serveur, elle vient du
 * contexte, car un même processus sert les deux langues. `use` peut être appelé dans une condition ou une boucle.
 */
// eslint-disable-next-line react-hooks/rules-of-hooks
export const lang = (): Lang => (typeof document === "undefined" ? use(Current) : toLang(document.documentElement.lang));
export const locale = () => localeOf(lang());
export const t: T = (s, ...args) => translate(lang() === "en" ? dict() : undefined, s, args);
export const size = (n: number) => fileSize(n, lang());

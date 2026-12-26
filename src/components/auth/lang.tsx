"use client";
import { LANGS, LANG_COOKIE, type Lang } from "@/lib/i18n/core";
import { lang } from "@/lib/i18n";
export function LangSwitch() {
  const now = lang();
  const pick = (l: Lang) => { document.cookie = `${LANG_COOKIE}=${l}; path=/; max-age=31536000; samesite=lax${location.protocol === "https:" ? "; secure" : ""}`; location.reload(); };
  return <div className="mt-8 flex gap-4 text-sm" role="group" aria-label="Langue / Language">{(Object.keys(LANGS) as Lang[]).map((l) => <button key={l} type="button" lang={l} aria-pressed={l === now} onClick={() => pick(l)} className={l === now ? "font-semibold" : "text-link hover:underline"}>{LANGS[l]}</button>)}</div>;
}

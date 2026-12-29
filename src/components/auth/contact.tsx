"use client";
import { ChevronDown } from "lucide-react";
import { useEffect, useState } from "react";
import { COUNTRIES, guessCountry, looksLikePhone, toLogin } from "@/domain/phone";
import { t } from "@/lib/i18n";

const KEY = "jigi-pays";
const start = () => { try { return localStorage.getItem(KEY) ?? guessCountry(Intl.DateTimeFormat().resolvedOptions().timeZone); } catch { return "BF"; } };
/** Lit le champ d'un formulaire : `login` et son pays deviennent une adresse, ou un numéro international. */
export function readContact(f: FormData, name = "login") {
  const iso = String(f.get("pays") ?? "") || start(); try { localStorage.setItem(KEY, iso); } catch { /* stockage refusé */ }
  return toLogin(String(f.get(name) ?? ""), iso);
}
/** Champ « e-mail ou numéro ». Le pays apparaît dès que la saisie ressemble à un numéro ; `only` : numéro seulement. */
export function ContactInput({ name = "login", only, autoComplete = "username" }: { name?: string; only?: boolean; autoComplete?: string }) {
  const [phone, setPhone] = useState(!!only), [iso, setIso] = useState("BF");
  useEffect(() => setIso(start()), []);
  return (
    <span className="flex gap-2">
      <input className="field min-w-0 flex-1" name={name} type={only ? "tel" : "text"} inputMode={only ? "tel" : "email"} autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete={only ? "tel" : autoComplete} maxLength={200} required onChange={(e) => { if (!only) setPhone(looksLikePhone(e.target.value) && !e.target.value.trim().startsWith("+")); }} />
      {/* Après le champ dans la page : l'étiquette du formulaire désigne ainsi le champ, pas le pays. */}
      {phone && <span className="field relative order-first flex w-[5.5rem] shrink-0 items-center justify-between focus-within:border-brand-500 focus-within:ring-2 focus-within:ring-brand-500/25"><span aria-hidden>+{COUNTRIES.find((c) => c.iso === iso)?.dial}</span><ChevronDown aria-hidden className="h-4 w-4 text-ink-muted" /><select name="pays" className="absolute inset-0 w-full cursor-pointer opacity-0" aria-label={t("Pays")} value={iso} onChange={(e) => setIso(e.target.value)}>{COUNTRIES.map((c) => <option key={c.iso} value={c.iso}>{`${t(c.name)} (+${c.dial})`}</option>)}</select></span>}
    </span>
  );
}

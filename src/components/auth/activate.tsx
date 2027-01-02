"use client";
import { useState } from "react";
import { ErrorNote } from "@/components/ui";
import { api, message } from "@/lib/api";
import { t } from "@/lib/i18n";
const same = (a: string, b: string) => a.trim().localeCompare(b.trim(), "fr", { sensitivity: "base" }) === 0;
/** Aucun choix d'avance si aucun espace ne porte le nom de l'entreprise : relier le mauvais mélangerait deux entreprises.
 *  Relier un espace Jigi existant, ou en créer un. */
export function ActivateForm({ spaces, company, next }: { spaces: { id: string; name: string }[]; company: string; next: string }) {
  const [pick, setPick] = useState<string | null>(spaces.length ? spaces.find((o) => same(o.name, company))?.id ?? null : ""), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const option = (id: string, title: string, text: string) => <label key={id} className="flex cursor-pointer gap-3 rounded-xl border border-line p-3 has-[:checked]:border-brand-500 has-[:checked]:bg-tint"><input type="radio" name="espace" className="mt-1" checked={pick === id} onChange={() => setPick(id)} /><span><b className="block text-sm font-semibold">{title}</b><span className="text-xs text-ink-muted">{text}</span></span></label>;
  return <form className="space-y-3" onSubmit={async (e) => { e.preventDefault(); setBusy(true); setError(""); try { await api("/kudi/activate", "POST", { espace: pick ?? "" }); location.assign(next); } catch (x) { setError(message(x)); setBusy(false); } }}>
    {!!spaces.length && <>{spaces.map((o) => option(o.id, t`Relier mon espace « ${o.name} »`, t("Seulement s'il est à la même entreprise. Ses messages et ses membres restent ; son offre suivra celle de Kudi.")))}{option("", t("Créer un nouvel espace"), t("Vide, séparé de vos espaces actuels."))}</>}
    <ErrorNote>{error}</ErrorNote><button className="btn-primary w-full" disabled={busy || pick === null}>{busy ? t("Un instant…") : pick ? t("Relier cet espace à Kudi") : t("Créer l'espace Jigi")}</button></form>;
}

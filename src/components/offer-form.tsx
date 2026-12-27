"use client";
import { useState } from "react";
import { ErrorNote, Field } from "@/components/ui";
import { api, message } from "@/lib/api";
import { t } from "@/lib/i18n";
export function OfferForm({ kind, start }: { kind: "COMPANY" | "KUDI" | "OTHER"; start: { company: string; name: string; email: string } }) {
  const [error, setError] = useState(""), [busy, setBusy] = useState(false), [ok, setOk] = useState(false);
  if (ok) return <div role="status" className="rounded-lg bg-accent-500/10 px-4 py-4"><b>{t("Votre demande est bien arrivée.")}</b><p className="mt-1 text-sm text-ink-muted">{t("Nous vous répondons par e-mail ou par téléphone.")}</p></div>;
  return <form className="space-y-4" onSubmit={async (e) => { e.preventDefault(); setBusy(true); setError(""); try { await api("/requests", "POST", Object.fromEntries(new FormData(e.currentTarget))); setOk(true); } catch (err) { setError(message(err)); setBusy(false); } }}>
    <Field label={t("Votre besoin")}><select className="field" name="kind" defaultValue={kind}><option value="COMPANY">{t("Offre Entreprise")}</option><option value="KUDI">{t("Option Jigi pour Kudi")}</option><option value="OTHER">{t("Un besoin plus grand, ou une question")}</option></select></Field>
    <div className="grid gap-4 sm:grid-cols-2"><Field label={t("Entreprise")}><input className="field" name="company" autoComplete="organization" defaultValue={start.company} maxLength={120} required /></Field><Field label={t("Votre nom")}><input className="field" name="name" autoComplete="name" defaultValue={start.name} maxLength={80} required /></Field><Field label={t("Adresse e-mail")}><input className="field" name="email" type="email" autoComplete="email" defaultValue={start.email} maxLength={200} required /></Field><Field label={t("Téléphone (facultatif)")}><input className="field" name="phone" type="tel" autoComplete="tel" maxLength={40} /></Field><Field label={t("Nombre d'utilisateurs")}><input className="field" name="users" type="number" min={1} max={100000} /></Field></div>
    <Field label={t("Votre message (facultatif)")}><textarea className="field" name="message" rows={4} maxLength={1500} /></Field>
    <div className="absolute -left-[9999px]" aria-hidden><label>Site<input name="site" tabIndex={-1} autoComplete="off" /></label></div>
    <ErrorNote>{error}</ErrorNote><button className="btn-primary w-full sm:w-auto" disabled={busy}>{busy ? t("Un instant…") : t("Envoyer la demande")}</button><p className="text-xs text-ink-muted">{t("Ces informations servent uniquement à répondre à votre demande.")}</p>
  </form>;
}

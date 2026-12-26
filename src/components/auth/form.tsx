"use client";
import { useState } from "react";
import { RequestError, api, message } from "@/lib/api";
import { ErrorNote, Field } from "@/components/ui";
import { t } from "@/lib/i18n";

export interface Input { name: string; label: string; type?: string; hint?: string; autoComplete?: string }
/** Formulaire d'accès : envoie à l'API, puis ouvre `next` (rechargement complet, la session vient de changer). */
export function AuthForm({ action, fields, submit, next, extra, done }: { action: string; fields: Input[]; submit: string; next?: string; extra?: Record<string, string>; done?: string }) {
  const [error, setError] = useState(""), [busy, setBusy] = useState(false), [ok, setOk] = useState(false), [mfa, setMfa] = useState(false);
  if (ok && done) return <p role="status" className="rounded-lg bg-accent-500/10 px-3 py-3 text-sm text-accent-600 dark:text-accent-400">{done}</p>;
  return (
    <form className="space-y-4" onSubmit={async (e) => {
      e.preventDefault(); setBusy(true); setError("");
      try { await api(action, "POST", { ...extra, ...Object.fromEntries(new FormData(e.currentTarget)) }); if (next) location.assign(next); else { setOk(true); setBusy(false); } }
      catch (err) { setBusy(false); if (err instanceof RequestError && err.code === "mfa_required" && !mfa) return setMfa(true); setError(message(err)); }
    }}>
      {fields.map((f) => <Field key={f.name} label={f.label} hint={f.hint}><input className="field" name={f.name} type={f.type ?? "text"} autoComplete={f.autoComplete} required /></Field>)}
      {mfa && <Field label={t("Code de vérification")} hint={t("Celui de votre application d'authentification, ou un code de secours.")}><input className="field" name="code" autoComplete="one-time-code" required autoFocus /></Field>}
      <ErrorNote>{error}</ErrorNote>
      <button className="btn-primary w-full" disabled={busy}>{busy ? t("Un instant…") : submit}</button>
    </form>
  );
}

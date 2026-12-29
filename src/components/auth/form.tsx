"use client";
import { useState } from "react";
import { RequestError, api, message } from "@/lib/api";
import { ErrorNote, Field, PasswordInput } from "@/components/ui";
import { t } from "@/lib/i18n";
import { ContactInput, readContact } from "./contact";

export interface Input { name: string; label: string; type?: string; hint?: string; autoComplete?: string }
/** Type « contact » : e-mail ou numéro, envoyé sous le nom `login`. */
const values = (f: FormData) => { const v: Record<string, unknown> = Object.fromEntries(f); if ("login" in v) v.login = readContact(f); delete v.pays; return v; };
/** Formulaire d'accès : envoie à l'API, puis ouvre `next` (rechargement complet, la session vient de changer). */
export function AuthForm({ action, fields, submit, next, extra, done }: { action: string; fields: Input[]; submit: string; next?: string; extra?: Record<string, string>; done?: string }) {
  const [error, setError] = useState(""), [busy, setBusy] = useState(false), [ok, setOk] = useState(false), [mfa, setMfa] = useState(false);
  if (ok && done) return <p role="status" className="rounded-lg bg-accent-500/10 px-3 py-3 text-sm text-accent-600 dark:text-accent-400">{done}</p>;
  return (
    <form className="space-y-4" onSubmit={async (e) => {
      e.preventDefault(); setBusy(true); setError("");
      try { await api(action, "POST", { ...extra, ...values(new FormData(e.currentTarget)) }); if (next) location.assign(next); else { setOk(true); setBusy(false); } }
      catch (err) { setBusy(false); if (err instanceof RequestError && err.code === "mfa_required" && !mfa) return setMfa(true); setError(message(err)); }
    }}>
      {fields.map((f) => <Field key={f.name} label={f.label} hint={f.hint}>{f.type === "contact" ? <ContactInput autoComplete={f.autoComplete} /> : f.type === "password" ? <PasswordInput name={f.name} autoComplete={f.autoComplete} required /> : <input className="field" name={f.name} type={f.type ?? "text"} autoComplete={f.autoComplete} required />}</Field>)}
      {mfa && <Field label={t("Code de vérification")} hint={t("Celui de votre application d'authentification, ou un code de secours.")}><input className="field" name="code" autoComplete="one-time-code" required autoFocus /></Field>}
      <ErrorNote>{error}</ErrorNote>
      <button className="btn-primary w-full" disabled={busy}>{busy ? t("Un instant…") : submit}</button>
    </form>
  );
}

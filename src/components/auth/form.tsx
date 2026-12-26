"use client";
import { useState } from "react";
import { api, message } from "@/lib/api";
import { ErrorNote, Field } from "@/components/ui";

export interface Input { name: string; label: string; type?: string; hint?: string; autoComplete?: string }
/** Formulaire d'accès : envoie à l'API, puis ouvre `next` (rechargement complet, la session vient de changer). */
export function AuthForm({ action, fields, submit, next, extra, done }: { action: string; fields: Input[]; submit: string; next?: string; extra?: Record<string, string>; done?: string }) {
  const [error, setError] = useState(""), [busy, setBusy] = useState(false), [ok, setOk] = useState(false);
  if (ok && done) return <p role="status" className="rounded-lg bg-accent-500/10 px-3 py-3 text-sm text-accent-600 dark:text-accent-400">{done}</p>;
  return (
    <form className="space-y-4" onSubmit={async (e) => {
      e.preventDefault(); setBusy(true); setError("");
      try { await api(action, "POST", { ...extra, ...Object.fromEntries(new FormData(e.currentTarget)) }); if (next) location.assign(next); else { setOk(true); setBusy(false); } }
      catch (err) { setError(message(err)); setBusy(false); }
    }}>
      {fields.map((f) => <Field key={f.name} label={f.label} hint={f.hint}><input className="field" name={f.name} type={f.type ?? "text"} autoComplete={f.autoComplete} required /></Field>)}
      <ErrorNote>{error}</ErrorNote>
      <button className="btn-primary w-full" disabled={busy}>{busy ? "Un instant…" : submit}</button>
    </form>
  );
}

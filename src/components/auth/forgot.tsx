"use client";
import { useState } from "react";
import { ErrorNote, Field } from "@/components/ui";
import { formatPhone } from "@/domain/phone";
import { api, message } from "@/lib/api";
import { t } from "@/lib/i18n";
import { ContactInput, readContact } from "./contact";

/** Un lien par e-mail, ou un code par SMS puis le nouveau mot de passe. */
export function ForgotForm() {
  const [error, setError] = useState(""), [busy, setBusy] = useState(false), [sent, setSent] = useState<{ channel: "email" | "sms"; phone?: string } | null>(null);
  const run = (fn: (f: FormData) => Promise<void>) => async (e: React.FormEvent<HTMLFormElement>) => { e.preventDefault(); const f = new FormData(e.currentTarget); setBusy(true); setError(""); try { await fn(f); } catch (err) { setError(message(err)); } setBusy(false); };
  if (sent?.channel === "email") return <p role="status" className="rounded-lg bg-accent-500/10 px-3 py-3 text-sm text-accent-600 dark:text-accent-400">{t("Si un compte existe avec cette adresse, un e-mail vient de partir.")}</p>;
  if (sent) return (
    <form key="code" className="space-y-4" onSubmit={run(async (f) => { await api("/auth/reset", "POST", { phone: sent.phone, code: f.get("code"), password: f.get("password") }); location.assign("/connexion"); })}>
      <p role="status" className="text-sm">{t`Si un compte existe avec le ${formatPhone(sent.phone!)}, un code vient de partir par SMS.`}</p>
      <Field label={t("Code reçu par SMS")}><input className="field text-center text-lg tracking-widest" name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={12} required autoFocus /></Field>
      <Field label={t("Nouveau mot de passe")} hint={t("12 caractères au moins, avec majuscule, minuscule et chiffre.")}><input className="field" name="password" type="password" autoComplete="new-password" required /></Field>
      <ErrorNote>{error}</ErrorNote><button className="btn-primary w-full" disabled={busy}>{t("Enregistrer")}</button>
      <button type="button" className="text-sm text-link hover:underline" onClick={() => { setSent(null); setError(""); }}>{t("Recevoir un autre code")}</button>
    </form>);
  return (
    <form key="qui" className="space-y-4" onSubmit={run(async (f) => { setSent(await api("/auth/forgot", "POST", { login: readContact(f) })); })}>
      <Field label={t("Adresse e-mail ou numéro de téléphone")}><ContactInput /></Field>
      <ErrorNote>{error}</ErrorNote><button className="btn-primary w-full" disabled={busy}>{t("Continuer")}</button>
    </form>);
}

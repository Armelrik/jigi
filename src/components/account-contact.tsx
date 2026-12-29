"use client";
import { useState } from "react";
import { ContactInput, readContact } from "@/components/auth/contact";
import { useApp } from "@/components/shell/context";
import { ErrorNote, Field, Modal } from "@/components/ui";
import { formatPhone } from "@/domain/phone";
import { api, message } from "@/lib/api";
import { t } from "@/lib/i18n";

type Open = "phone" | "email" | "code" | "remove" | null;
/** Adresse e-mail et numéro qui servent à se connecter : ajout, confirmation, retrait. */
export function ContactSettings({ className, heading }: { className: string; heading: string }) {
  const { me, refreshMe } = useApp(), u = me.user, [open, setOpen] = useState<Open>(null), [note, setNote] = useState(""), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const act = async (fn: () => Promise<unknown>) => { setBusy(true); setError(""); setNote(""); try { await fn(); refreshMe(); setBusy(false); return true; } catch (e) { setError(message(e)); setBusy(false); return false; } };
  const show = (o: Open) => { setError(""); setNote(""); setOpen(o); };
  const state = (ok: boolean) => <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${ok ? "bg-accent-500/15 text-accent-600 dark:text-accent-400" : "bg-amber-500/15 text-amber-800 dark:text-amber-200"}`}>{ok ? t("Confirmé") : t("Non confirmé")}</span>;
  const row = "flex flex-wrap items-center gap-x-3 gap-y-2 text-sm", soft = "btn-soft px-2.5 py-1.5 text-xs";
  const askCode = () => act(() => api("/me/phone", "POST", {})).then((ok) => { if (ok) setOpen("code"); });
  return (
    <section className={className}><h2 className={heading}>{t("Connexion")}</h2>
      <p className="text-sm text-ink-muted">{t("L'adresse ou le numéro que vous entrez avec votre mot de passe.")}</p>
      <div className={row}><b className="w-full font-medium sm:w-24">{t("E-mail")}</b>{u.email ? <><span className="min-w-0 break-all">{u.email}</span>{state(u.emailVerified)}{!u.emailVerified && <button className={soft} disabled={busy} onClick={() => void act(async () => { const { sent } = await api<{ sent: boolean }>("/me/verification", "POST", {}); setNote(sent ? t("L'e-mail de confirmation est parti. Regardez aussi dans les courriers indésirables.") : t("L'e-mail n'a pas pu partir. Réessayez plus tard.")); })}>{t("Renvoyer l'e-mail")}</button>}</> : <button className={soft} onClick={() => show("email")}>{t("Ajouter une adresse e-mail")}</button>}</div>
      <div className={row}><b className="w-full font-medium sm:w-24">{t("Téléphone")}</b>{u.phone ? <><span>{formatPhone(u.phone)}</span>{state(u.phoneVerified)}{!u.phoneVerified && me.smsEnabled && <button className={soft} disabled={busy} onClick={askCode}>{t("Confirmer par SMS")}</button>}<button className={soft} onClick={() => show("phone")}>{t("Changer")}</button>{u.email && <button className={soft} onClick={() => show("remove")}>{t("Retirer")}</button>}</> : <button className={soft} onClick={() => show("phone")}>{t("Ajouter un numéro")}</button>}</div>
      {u.phone && !u.email && <p className="text-xs text-ink-muted">{t("Ajoutez aussi une adresse e-mail si vous en avez une : elle permet de retrouver votre mot de passe.")}</p>}
      {note && <p role="status" className="text-sm">{note}</p>}{!open && <ErrorNote>{error}</ErrorNote>}
      {open === "code" && <Modal title={t("Confirmer votre numéro")} onClose={() => show(null)}><form className="space-y-4" onSubmit={async (e) => { e.preventDefault(); const code = new FormData(e.currentTarget).get("code"); if (await act(() => api("/me/phone", "PATCH", { code }))) setOpen(null); }}><Field label={t("Code reçu par SMS")}><input className="field text-center text-lg tracking-widest" name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={12} required autoFocus /></Field><ErrorNote>{error}</ErrorNote><button className="btn-primary w-full" disabled={busy}>{t("Confirmer")}</button></form></Modal>}
      {(open === "phone" || open === "email" || open === "remove") && <Modal title={open === "email" ? t("Ajouter une adresse e-mail") : open === "remove" ? t("Retirer le numéro") : t("Numéro de téléphone")} onClose={() => show(null)}><form className="space-y-4" onSubmit={async (e) => { e.preventDefault(); const f = new FormData(e.currentTarget), password = String(f.get("current") ?? ""); if (await act(() => api("/me/contact", "PUT", { password, ...(open === "email" ? { email: f.get("email") } : { phone: open === "remove" ? null : readContact(f, "phone") }) }))) setOpen(null); }}>
        {open === "phone" && <Field label={t("Numéro de téléphone")} hint={t("Vous pourrez vous connecter avec ce numéro et votre mot de passe habituel.")}><ContactInput name="phone" only /></Field>}
        {open === "email" && <Field label={t("Adresse e-mail")}><input className="field" name="email" type="email" autoComplete="email" required /></Field>}
        {open === "remove" && <p className="text-sm">{t("Vous ne pourrez plus vous connecter avec ce numéro.")}</p>}
        <Field label={t("Mot de passe actuel")}><input className="field" type="password" name="current" autoComplete="current-password" required /></Field>
        <ErrorNote>{error}</ErrorNote><button className="btn-primary w-full" disabled={busy}>{open === "remove" ? t("Retirer") : t("Enregistrer")}</button></form></Modal>}
    </section>
  );
}

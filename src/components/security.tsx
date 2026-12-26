"use client";
import { Check, Copy, Laptop, Smartphone } from "lucide-react";
import { useState } from "react";
import useSWR from "swr";
import { renderSVG } from "uqr";
import { ErrorNote, Field, Modal } from "@/components/ui";
import { useApp } from "@/components/shell/context";
import { api, get, message } from "@/lib/api";
import { dayLabel, time } from "@/lib/format";
import type { SecurityDto } from "@/lib/types";
import { t } from "@/lib/i18n";

function device(agent: string | null, mobile: boolean) {
  if (mobile) return t("Application mobile");
  const a = agent ?? "", nav = /Edg\//.test(a) ? "Edge" : /OPR\//.test(a) ? "Opera" : /Firefox\//.test(a) ? "Firefox" : /Chrome\//.test(a) ? "Chrome" : /Safari\//.test(a) ? "Safari" : t("Navigateur");
  const os = /iPhone|iPad/.test(a) ? t("iPhone ou iPad") : /Android/.test(a) ? "Android" : /Windows/.test(a) ? "Windows" : /Mac OS/.test(a) ? "Mac" : /Linux/.test(a) ? "Linux" : "";
  return os ? t`${nav} sur ${os}` : nav;
}
const Password = ({ label = t("Mot de passe actuel"), name = "current", fresh }: { label?: string; name?: string; fresh?: boolean }) => <Field label={label} hint={fresh ? t("12 caractères au moins, avec majuscule, minuscule et chiffre.") : undefined}><input className="field" type="password" name={name} autoComplete={fresh ? "new-password" : "current-password"} required /></Field>;

/** Formulaire en fenêtre : garde l'erreur affichée et se ferme quand l'action réussit. */
function Ask({ title, submit, onClose, onSubmit, children }: { title: string; submit: string; onClose: () => void; onSubmit: (f: FormData) => Promise<boolean | void>; children: React.ReactNode }) {
  const [error, setError] = useState(""), [busy, setBusy] = useState(false);
  return <Modal title={title} onClose={onClose}><form className="space-y-4" onSubmit={async (e) => { e.preventDefault(); setBusy(true); setError(""); try { if (!(await onSubmit(new FormData(e.currentTarget)))) onClose(); } catch (err) { setError(message(err)); } setBusy(false); }}>{children}<ErrorNote>{error}</ErrorNote><button className="btn-primary w-full" disabled={busy}>{submit}</button></form></Modal>;
}
function MfaSetup({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [setup, setSetup] = useState<{ secret: string; uri: string } | null>(null), [codes, setCodes] = useState<string[] | null>(null), [copied, setCopied] = useState(false);
  if (codes) return (
    <Modal title={t("Vos codes de secours")} onClose={onClose}><p className="mb-3 text-sm">{t("La double authentification est active. Gardez ces codes hors de votre téléphone : chacun remplace une fois l'application si vous la perdez.")}{" "}<b>{t("Ils ne seront plus affichés.")}</b></p>
      <ul className="grid grid-cols-2 gap-2 rounded-lg bg-surface-muted p-4 text-center font-mono text-sm" data-testid="secours">{codes.map((c) => <li key={c}>{c}</li>)}</ul>
      <div className="mt-4 flex gap-2"><button className="btn-soft flex-1" onClick={() => void navigator.clipboard.writeText(codes.join("\n")).then(() => setCopied(true), () => {})}>{copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}{copied ? t("Copiés") : t("Copier")}</button><button className="btn-primary flex-1" onClick={onClose}>{t("Je les ai notés")}</button></div></Modal>);
  if (!setup) return <Ask key="mdp" title={t("Activer la double authentification")} submit={t("Continuer")} onClose={onClose} onSubmit={async (f) => { setSetup(await api("/me/security/mfa", "POST", { password: f.get("current") })); return true; }}><p className="text-sm text-ink-muted">{t("À chaque connexion, un code de votre téléphone s'ajoutera au mot de passe. Il vous faut une application comme Google Authenticator, Microsoft Authenticator ou 2FAS.")}</p><Password /></Ask>;
  return (
    <Ask key="code" title={t("Scannez ce code")} submit={t("Activer")} onClose={onClose} onSubmit={async (f) => { const r = await api<{ recoveryCodes: string[] }>("/me/security/mfa", "PATCH", { code: f.get("code") }); onDone(); setCodes(r.recoveryCodes); return true; }}>
      <div className="mx-auto w-52 rounded-xl bg-white p-2" role="img" aria-label={t("QR code à scanner avec l'application d'authentification")} dangerouslySetInnerHTML={{ __html: renderSVG(setup.uri, { border: 1 }) }} />
      <p className="text-center text-xs text-ink-muted">{t("Ou saisissez cette clé :")}{" "}<code className="break-all font-mono text-ink" data-testid="cle">{setup.secret}</code></p>
      <Field label={t("Code à 6 chiffres affiché par l'application")}><input className="field text-center text-lg tracking-widest" name="code" inputMode="numeric" autoComplete="one-time-code" required autoFocus /></Field>
    </Ask>);
}
export function SecuritySettings({ className, heading }: { className: string; heading: string }) {
  const { refreshMe } = useApp(), { data: d, error, mutate } = useSWR<SecurityDto>("/me/security", get), [dialog, setDialog] = useState<"password" | "on" | "off" | null>(null), [note, setNote] = useState(""), [fail, setFail] = useState("");
  const close = () => { setDialog(null); void mutate(); }, revoke = async (id?: string) => { setFail(""); try { await api("/me/security/sessions", "DELETE", { id }); } catch (e) { setFail(message(e)); } void mutate(); };
  if (!d) return <ErrorNote>{error && message(error)}</ErrorNote>;
  return (
    <section className={className}><h2 className={heading}>{t("Sécurité")}</h2>
      {d.hasPassword ? <>
        <div className="flex flex-wrap items-center gap-3"><div className="min-w-0 flex-1 basis-60"><p className="text-sm font-medium">{t("Double authentification")}</p><p className="text-sm text-ink-muted">{d.mfa ? t`Active. ${d.recoveryLeft} code${d.recoveryLeft > 1 ? "s" : ""} de secours restant${d.recoveryLeft > 1 ? "s" : ""}.` : d.mfaAvailable ? t("Protège votre compte même si votre mot de passe est volé.") : t("Non disponible sur ce serveur.")}</p></div>{(d.mfa || d.mfaAvailable) && <button className={d.mfa ? "btn-soft" : "btn-primary"} onClick={() => setDialog(d.mfa ? "off" : "on")}>{d.mfa ? t("Désactiver") : t("Activer")}</button>}</div>
        <div className="flex flex-wrap items-center gap-3"><div className="min-w-0 flex-1 basis-60"><p className="text-sm font-medium">{t("Mot de passe")}</p><p className="text-sm text-ink-muted">{note || t("Le changer déconnecte vos autres appareils.")}</p></div><button className="btn-soft" onClick={() => setDialog("password")}>{t("Changer")}</button></div>
      </> : <p className="text-sm text-ink-muted">{t("Vous entrez par Kudi : votre mot de passe et sa protection se gèrent dans Kudi.")}</p>}
      <div><div className="mb-2 flex items-center justify-between gap-3"><p className="text-sm font-medium">{t("Appareils connectés")}</p>{d.sessions.length > 1 && <button className="text-sm font-medium text-link hover:underline" onClick={() => void revoke()}>{t("Déconnecter les autres")}</button>}</div>
        <ul className="divide-y divide-line rounded-lg border border-line">{d.sessions.map((x) => <li key={x.id} data-testid="appareil" className="flex items-center gap-3 px-3 py-2.5 text-sm">{x.mobile || /Mobile|Android|iPhone/.test(x.agent ?? "") ? <Smartphone className="h-5 w-5 text-ink-muted" /> : <Laptop className="h-5 w-5 text-ink-muted" />}<span className="min-w-0 flex-1"><span className="block truncate">{device(x.agent, x.mobile)}</span><span className="text-xs text-ink-muted">{x.current ? t("Cet appareil") : t`Vu ${dayLabel(x.lastSeenAt).toLowerCase()} à ${time(x.lastSeenAt)}`}</span></span>{!x.current && <button className="btn-soft px-3 py-1.5 text-xs" onClick={() => void revoke(x.id)}>{t("Déconnecter")}</button>}</li>)}</ul></div>
      <ErrorNote>{fail}</ErrorNote>
      {dialog === "password" && <Ask title={t("Changer de mot de passe")} submit={t("Changer")} onClose={close} onSubmit={async (f) => { await api("/me/security/password", "POST", { current: f.get("current"), password: f.get("password") }); setNote(t("Mot de passe changé, vos autres appareils sont déconnectés.")); }}><Password /><Password label={t("Nouveau mot de passe")} name="password" fresh /></Ask>}
      {dialog === "on" && <MfaSetup onClose={close} onDone={() => { void mutate(); refreshMe(); }} />}
      {dialog === "off" && <Ask title={t("Désactiver la double authentification")} submit={t("Désactiver")} onClose={close} onSubmit={async (f) => { await api("/me/security/mfa", "DELETE", { password: f.get("current"), code: f.get("code") }); }}><Password /><Field label={t("Code de l'application ou code de secours")}><input className="field" name="code" autoComplete="one-time-code" required /></Field></Ask>}
    </section>
  );
}

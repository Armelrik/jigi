"use client";
import { useState } from "react";
import { ErrorNote, Field, Modal } from "@/components/ui";
import { useApp } from "@/components/shell/context";
import { api, message } from "@/lib/api";
import { clearLocal } from "@/lib/local";
import { t } from "@/lib/i18n";

export function DangerZone({ className, heading }: { className: string; heading: string }) {
  const { me } = useApp(), [what, setWhat] = useState<"space" | "account" | null>(null), [error, setError] = useState(""), [busy, setBusy] = useState(false), owner = me.role === "OWNER", red = "btn border border-red-500/40 text-red-700 hover:bg-red-500/10 dark:text-red-300";
  return (
    <section className={className}><h2 className={heading}>{t("Suppression")}</h2>
      {owner && <div className="flex flex-wrap items-center gap-3"><p className="min-w-0 flex-1 basis-60 text-sm text-ink-muted">{t("Supprimer l'espace")}{" "}<b className="text-ink">{me.org.name}</b>{" "}{t("efface pour tous ses messages, réunions et fichiers.")}</p><button className={red} onClick={() => setWhat("space")}>{t("Supprimer l'espace")}</button></div>}
      <div className="flex flex-wrap items-center gap-3"><p className="min-w-0 flex-1 basis-60 text-sm text-ink-muted">{owner ? t("Pour supprimer votre compte, transférez ou supprimez d'abord les espaces dont vous êtes propriétaire.") : t("Supprimer votre compte efface votre identité. Vos messages restent dans les conversations, sous « Ancien membre ».")}</p>{!owner && <button className={red} onClick={() => setWhat("account")}>{t("Supprimer mon compte")}</button>}</div>
      {what && <Modal title={what === "space" ? t("Supprimer l'espace ?") : t("Supprimer votre compte ?")} onClose={() => { setWhat(null); setError(""); }}><form className="space-y-4" onSubmit={async (e) => {
        e.preventDefault(); setBusy(true); setError(""); const f = new FormData(e.currentTarget), password = String(f.get("password") ?? "") || undefined;
        try { if (what === "space") await api("/organization", "DELETE", { name: f.get("name"), password }); else await api("/me/account", "DELETE", { password }); clearLocal(); location.assign(what === "space" ? "/" : "/connexion"); } catch (err) { setError(message(err)); setBusy(false); }
      }}>
        <p className="text-sm">{t("Cette action est")}{" "}<b>{t("définitive")}</b>. {what === "space" ? t("Aucune récupération ne sera possible.") : t("Vous perdrez l'accès à tous vos espaces.")}</p>
        {what === "space" && <Field label={t`Pour confirmer, saisissez « ${me.org.name} »`}><input className="field" name="name" autoComplete="off" required /></Field>}
        <Field label={t("Mot de passe Jigi")} hint={me.org.kudi ? t("Laissez vide si vous entrez par Kudi et n'en avez pas.") : undefined}><input className="field" type="password" name="password" autoComplete="current-password" /></Field>
        <ErrorNote>{error}</ErrorNote><button className="btn-danger w-full" disabled={busy}>{busy ? t("Suppression…") : t("Supprimer définitivement")}</button></form></Modal>}
    </section>
  );
}

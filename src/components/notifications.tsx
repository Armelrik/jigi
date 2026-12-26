"use client";
import { useEffect, useState } from "react";
import useSWR from "swr";
import { useApp } from "@/components/shell/context";
import { ErrorNote, Field } from "@/components/ui";
import { api, get, message } from "@/lib/api";
import { disablePush, enablePush, needsInstall, pushEnabled, pushSupported, testPush } from "@/lib/push";
import { t } from "@/lib/i18n";

interface Prefs { publicKey: string | null; notify: "ALL" | "DIRECT" | "NONE"; preview: boolean; /** null : ce serveur n'envoie pas d'e-mails. */ email: boolean | null }
export function NotificationSettings({ className, heading }: { className: string; heading: string }) {
  const { me } = useApp(), { data, mutate } = useSWR<Prefs>("/push", get);
  const [on, setOn] = useState<boolean | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState(""), [msg, setMsg] = useState("");
  useEffect(() => { void pushEnabled(me.user.id).then(setOn, () => setOn(false)); }, [me.user.id]);
  if (!data) return null;
  const run = async (fn: () => Promise<string>) => { setBusy(true); setError(""); setMsg(""); try { setMsg(await fn()); } catch (e) { setError(message(e)); } setBusy(false); };
  const save = (p: Partial<Prefs>) => run(async () => { await api("/push", "PATCH", p); await mutate({ ...data, ...p }, { revalidate: false }); return t("Enregistré."); });
  return (
    <section className={className}><h2 className={heading}>{t("Notifications")}</h2>
      {!data.publicKey ? <p className="text-sm text-ink-muted">{t("Les notifications ne sont pas encore disponibles sur ce serveur.")}</p>
        : needsInstall() ? <p className="text-sm text-ink-muted">{t("Sur iPhone et iPad, ajoutez d'abord Jigi à l'écran d'accueil (Partager, puis « Sur l'écran d'accueil »), et ouvrez-le depuis son icône.")}</p>
        : on === null ? null : !pushSupported() ? <p className="text-sm text-ink-muted">{t("Ce navigateur ne prend pas en charge les notifications.")}</p>
        : <div className="flex flex-wrap items-center gap-3"><p className="flex-1 basis-60 text-sm">{on ? t("Cet appareil reçoit les notifications, même quand Jigi est fermé.") : t("Soyez prévenu d'un message ou d'un appel, même quand Jigi est fermé.")}</p>
            {on ? <><button className="btn-soft" disabled={busy} onClick={() => run(async () => { if (!(await testPush())) throw new Error(t("L'essai n'est pas parti. Désactivez puis réactivez les notifications.")); return t("Essai envoyé."); })}>{t("Envoyer un essai")}</button><button className="btn-soft" disabled={busy} onClick={() => run(async () => { await disablePush(); setOn(false); return t("Désactivées sur cet appareil."); })}>{t("Désactiver")}</button></>
              : <button className="btn-primary" disabled={busy} onClick={() => run(async () => { await enablePush(me.user.id, data.publicKey!); setOn(true); return t("Activées sur cet appareil."); })}>{t("Activer sur cet appareil")}</button>}</div>}
      {data.publicKey && <><Field label={t("Me prévenir pour")} hint={t("« Ne pas déranger » coupe toutes les notifications. Ce choix vaut pour l'espace actif.")}><select className="field" value={data.notify} disabled={busy} onChange={(e) => void save({ notify: e.target.value as Prefs["notify"] })}><option value="DIRECT">{t("Discussions privées, mentions, appels et réunions")}</option><option value="ALL">{t("Tous les messages")}</option><option value="NONE">{t("Rien")}</option></select></Field>
        <label className="flex items-start gap-3 text-sm"><input type="checkbox" className="mt-0.5 h-4 w-4 accent-brand-500" checked={data.preview} disabled={busy} onChange={(e) => void save({ preview: e.target.checked })} /><span>{t("Afficher le texte des messages et le titre des réunions")}<span className="block text-xs text-ink-muted">{t("Ils seront lisibles sur l'écran verrouillé.")}</span></span></label></>}
      {data.email !== null && <label className="flex items-start gap-3 text-sm"><input type="checkbox" className="mt-0.5 h-4 w-4 accent-brand-500" checked={data.email} disabled={busy} onChange={(e) => void save({ email: e.target.checked })} /><span>{t("M'écrire par e-mail quand une mention ou un message privé reste non lu")}<span className="block text-xs text-ink-muted">{t("Au plus un e-mail toutes les 2 heures, sans le texte des messages.")}</span></span></label>}
      <ErrorNote>{error}</ErrorNote><p role="status" className="text-sm text-accent-600 empty:hidden dark:text-accent-400">{msg}</p>
    </section>
  );
}

"use client";
import { useEffect, useState } from "react";
import useSWR from "swr";
import { useApp } from "@/components/shell/context";
import { ErrorNote, Field } from "@/components/ui";
import { api, get, message } from "@/lib/api";
import { disablePush, enablePush, needsInstall, pushEnabled, pushSupported, testPush } from "@/lib/push";

interface Prefs { publicKey: string | null; notify: "ALL" | "DIRECT" | "NONE"; preview: boolean }
export function NotificationSettings({ className, heading }: { className: string; heading: string }) {
  const { me } = useApp(), { data, mutate } = useSWR<Prefs>("/push", get);
  const [on, setOn] = useState<boolean | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState(""), [msg, setMsg] = useState("");
  useEffect(() => { void pushEnabled(me.user.id).then(setOn, () => setOn(false)); }, [me.user.id]);
  if (!data) return null;
  const run = async (fn: () => Promise<string>) => { setBusy(true); setError(""); setMsg(""); try { setMsg(await fn()); } catch (e) { setError(message(e)); } setBusy(false); };
  const save = (p: Partial<Prefs>) => run(async () => { await api("/push", "PATCH", p); await mutate({ ...data, ...p }, { revalidate: false }); return "Enregistré."; });
  return (
    <section className={className}><h2 className={heading}>Notifications</h2>
      {!data.publicKey ? <p className="text-sm text-ink-muted">Les notifications ne sont pas encore disponibles sur ce serveur.</p>
        : needsInstall() ? <p className="text-sm text-ink-muted">Sur iPhone et iPad, ajoutez d&apos;abord Jigi à l&apos;écran d&apos;accueil (Partager, puis « Sur l&apos;écran d&apos;accueil »), et ouvrez-le depuis son icône.</p>
        : on === null ? null : !pushSupported() ? <p className="text-sm text-ink-muted">Ce navigateur ne prend pas en charge les notifications.</p>
        : <div className="flex flex-wrap items-center gap-3"><p className="flex-1 basis-60 text-sm">{on ? "Cet appareil reçoit les notifications, même quand Jigi est fermé." : "Soyez prévenu d'un message ou d'un appel, même quand Jigi est fermé."}</p>
            {on ? <><button className="btn-soft" disabled={busy} onClick={() => run(async () => { if (!(await testPush())) throw new Error("L'essai n'est pas parti. Désactivez puis réactivez les notifications."); return "Essai envoyé."; })}>Envoyer un essai</button><button className="btn-soft" disabled={busy} onClick={() => run(async () => { await disablePush(); setOn(false); return "Désactivées sur cet appareil."; })}>Désactiver</button></>
              : <button className="btn-primary" disabled={busy} onClick={() => run(async () => { await enablePush(me.user.id, data.publicKey!); setOn(true); return "Activées sur cet appareil."; })}>Activer sur cet appareil</button>}</div>}
      {data.publicKey && <><Field label="Me prévenir pour" hint="« Ne pas déranger » coupe toutes les notifications. Ce choix vaut pour l'espace actif."><select className="field" value={data.notify} disabled={busy} onChange={(e) => void save({ notify: e.target.value as Prefs["notify"] })}><option value="DIRECT">Discussions privées, mentions, appels et réunions</option><option value="ALL">Tous les messages</option><option value="NONE">Rien</option></select></Field>
        <label className="flex items-start gap-3 text-sm"><input type="checkbox" className="mt-0.5 h-4 w-4 accent-brand-500" checked={data.preview} disabled={busy} onChange={(e) => void save({ preview: e.target.checked })} /><span>Afficher le texte des messages et le titre des réunions<span className="block text-xs text-ink-muted">Ils seront lisibles sur l&apos;écran verrouillé.</span></span></label></>}
      <ErrorNote>{error}</ErrorNote><p role="status" className="text-sm text-accent-600 empty:hidden dark:text-accent-400">{msg}</p>
    </section>
  );
}

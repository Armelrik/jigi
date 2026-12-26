"use client";
import { useEffect, useRef, useState } from "react";
import { Circle } from "lucide-react";
import { ErrorNote, Modal } from "@/components/ui";
import { api, message } from "@/lib/api";
import { cn } from "@/lib/cn";
import type { RoomInfo } from "@/lib/types";
import { t } from "@/lib/i18n";

/** Témoin permanent, annonce à chacun, et commande de l'hôte. */
export function Recording({ info, refresh, leave, pill }: { info: RoomInfo; refresh: () => void; leave: () => void; pill: string }) {
  const rec = info.recording, [ask, setAsk] = useState(false), [stop, setStop] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState(""), [video, setVideo] = useState(false), [text, setText] = useState(true), [told, setTold] = useState(false), mine = useRef(false);
  const on = !!rec; useEffect(() => { if (!on) { setTold(false); if (!busy) mine.current = false; } }, [on, busy]);
  const path = `/meetings/${info.meetingId}/recordings`;
  const start = async () => { setBusy(true); setError(""); setAsk(false); mine.current = true; setTimeout(refresh, 700); try { const r = await api<{ missing?: "video" | "audio" }>(path, "POST", { video, transcribe: text && info.canTranscribe }); if (r.missing) setError(r.missing === "video" ? t("L'image n'a pas pu être enregistrée : seul le son l'est.") : t("La transcription ne sera pas disponible : le son n'a pas pu être enregistré à part.")); } catch (e) { setError(message(e)); } setBusy(false); refresh(); };
  const end = async () => { setStop(false); try { await api(path, "DELETE"); } catch (e) { setError(message(e)); } refresh(); };
  const label = rec ? (rec.on ? t("Enregistrement") : t("Enregistrement dans un instant…")) : "";
  return (<>
    {rec ? (info.me.isHost && info.canRecord ? <button className={cn(pill, "bg-red-700 hover:bg-red-600")} onClick={() => setStop(true)} aria-label={t("Arrêter l'enregistrement")}><Circle className="h-3 w-3 animate-pulse fill-current" /><span>{label}</span></button> : <span role="status" className={cn(pill, "bg-red-700")}><Circle className="h-3 w-3 animate-pulse fill-current" />{label}</span>)
      : info.canRecord && <button className={pill} disabled={busy} onClick={() => { setError(""); setAsk(true); }}><Circle className="h-3.5 w-3.5 text-red-400" />{t("Enregistrer")}</button>}
    {error && <Modal title={t("Enregistrement")} onClose={() => setError("")}><ErrorNote>{error}</ErrorNote></Modal>}
    {ask && <Modal title={t("Enregistrer la réunion")} onClose={() => setAsk(false)}><div className="space-y-4 text-sm">
      <div className="space-y-2">{([[false, t("Son seul"), t("Léger, suffisant pour la transcription.")], ...(info.audioOnly ? [] : [[true, t("Vidéo et son"), t("Caméras et écran partagé. Fichier beaucoup plus lourd.")] as const])] as const).map(([v, l, hint]) => <label key={l} className={cn("flex cursor-pointer items-start gap-3 rounded-xl border p-3", video === v ? "border-brand-400 bg-tint" : "border-line")}><input type="radio" name="format" className="mt-0.5 h-4 w-4" checked={video === v} onChange={() => setVideo(v)} /><span><b className="font-semibold">{l}</b><span className="block text-xs text-ink-muted">{hint}</span></span></label>)}</div>
      {info.canTranscribe && <label className="flex items-start gap-3"><input type="checkbox" className="mt-0.5 h-4 w-4" checked={text} onChange={(e) => setText(e.target.checked)} /><span>{t("Transcrire la réunion et préparer un compte rendu")}<span className="block text-xs text-ink-muted">{t("Le son est transmis à Groq, prestataire situé aux États-Unis.")}</span></span></label>}
      <p className="text-ink-muted">{t("Tous les participants sont prévenus avant le début. Laissez à chacun la possibilité de refuser ou de quitter.")}</p>
      <button className="btn-primary w-full" onClick={() => void start()}>{t("Prévenir et enregistrer")}</button></div></Modal>}
    {stop && <Modal title={t("Arrêter l'enregistrement ?")} onClose={() => setStop(false)}><p className="mb-4 text-sm text-ink-muted">{t("Ce qui est déjà enregistré est gardé. La réunion continue.")}</p><button className="btn-danger w-full" onClick={() => void end()}>{t("Arrêter l'enregistrement")}</button></Modal>}
    {rec && !told && !mine.current && <Modal title={t("Cette réunion est enregistrée")} onClose={() => setTold(true)}><p className="mb-4 text-sm text-ink-muted">{rec.video ? t("L'hôte enregistre le son, les caméras et l'écran partagé.") : t("L'hôte enregistre le son.")}{" "}{t("Les participants de son entreprise pourront le réécouter et en lire la transcription. Si vous ne le souhaitez pas, coupez votre micro et parlez-en à l'hôte, ou quittez la réunion.")}</p><div className="flex flex-wrap justify-end gap-2"><button className="btn-soft" onClick={leave}>{t("Quitter la réunion")}</button><button className="btn-primary" onClick={() => setTold(true)}>{t("J'ai compris")}</button></div></Modal>}
  </>);
}

"use client";
import { ConnectionQuality, Track, type Participant } from "livekit-client";
import { useEffect, useRef, useState } from "react";
import { Hand, Link2, Lock, LockOpen, MessageCircle, Mic, MicOff, MonitorUp, PhoneOff, SendHorizontal, Shield, SignalHigh, SignalLow, SignalMedium, UserMinus, Users, Video, VideoOff, Wifi, X } from "lucide-react";
import { Avatar, Badge, Modal } from "@/components/ui";
import { api, message } from "@/lib/api";
import { cn } from "@/lib/cn";
import { time } from "@/lib/format";
import type { RoomInfo } from "@/lib/types";
import type { Mode, useRoom } from "./use-room";
import { Recording } from "./recording";
import { t } from "@/lib/i18n";

const MODES: { id: Mode; label: string; hint: string }[] = [
  { id: "auto", label: "Automatique", hint: "La qualité suit votre réseau." }, { id: "eco", label: "Vidéo réduite", hint: "360p au plus, 15 images par seconde." }, { id: "audio", label: "Audio seul", hint: "Aucune caméra reçue ni envoyée. L'écran partagé reste visible." },
];
const QUALITY: Partial<Record<ConnectionQuality, { label: string; icon: typeof SignalHigh; tone: string }>> = {
  [ConnectionQuality.Excellent]: { label: "Connexion stable", icon: SignalHigh, tone: "text-accent-400" }, [ConnectionQuality.Good]: { label: "Connexion correcte", icon: SignalMedium, tone: "text-accent-400" },
  [ConnectionQuality.Poor]: { label: "Connexion faible", icon: SignalLow, tone: "text-sun-400" }, [ConnectionQuality.Lost]: { label: "Connexion perdue", icon: SignalLow, tone: "text-red-400" },
};
const roleOf = (p: Participant) => { try { return (JSON.parse(p.metadata || "{}") as { role?: string }).role; } catch { return undefined; } };

function Media({ p, source, contain }: { p: Participant; source: Track.Source; contain?: boolean }) {
  const ref = useRef<HTMLVideoElement>(null), track = p.getTrackPublication(source)?.track;
  useEffect(() => { const el = ref.current; if (!track || !el) return; track.attach(el); return () => { track.detach(el); }; }, [track]);
  return <video ref={ref} autoPlay playsInline muted className={cn("h-full w-full", contain ? "object-contain" : "object-cover", p.isLocal && !contain && "-scale-x-100")} />;
}
function Sound({ p }: { p: Participant }) {
  const mic = p.getTrackPublication(Track.Source.Microphone)?.track, screen = p.getTrackPublication(Track.Source.ScreenShareAudio)?.track;
  useEffect(() => { const els = [mic, screen].flatMap((t) => (t ? [{ t, el: t.attach() }] : [])); return () => els.forEach(({ t, el }) => { t.detach(el); el.remove(); }); }, [mic, screen]);
  return null;
}
function Tile({ p, small, photo }: { p: Participant; small?: boolean; photo?: string }) {
  const cam = p.isCameraEnabled && p.getTrackPublication(Track.Source.Camera)?.track;
  return (
    <figure data-testid="tile" data-name={p.name} data-video={cam ? "on" : "off"} className={cn("relative min-h-0 overflow-hidden rounded-xl bg-navy-800 outline-2 -outline-offset-2", p.isSpeaking ? "outline outline-accent-400" : "outline-transparent", small && "aspect-video w-40 shrink-0 lg:w-full")}>
      {cam ? <Media p={p} source={Track.Source.Camera} /> : <div className="grid h-full place-items-center"><Avatar name={p.name || "?"} photo={photo} size={small ? 44 : 88} /></div>}
      {p.attributes.main && <span className="absolute left-2 top-2 grid h-8 w-8 place-items-center rounded-full bg-sun-400 text-navy-950" title={t("Main levée")}><Hand className="h-4 w-4" /><span className="sr-only">{t("Main levée")}</span></span>}
      <figcaption className="absolute inset-x-2 bottom-2 flex items-center justify-between gap-2 text-xs text-white"><span className="truncate rounded-md bg-navy-950/75 px-2 py-1">{p.name}{p.isLocal && ` ${t("(vous)")}`}</span>{!p.isMicrophoneEnabled && <span className="rounded-md bg-navy-950/75 p-1"><MicOff className="h-3.5 w-3.5" /><span className="sr-only">{t("Micro coupé")}</span></span>}</figcaption>
    </figure>
  );
}

export function Stage({ r, info, code, refresh }: { r: ReturnType<typeof useRoom>; info: RoomInfo; code: string; refresh: () => void }) {
  const [panel, setPanel] = useState<"people" | "chat" | null>(null), [net, setNet] = useState(false), [leaving, setLeaving] = useState(false), [seen, setSeen] = useState(0), [err, setErr] = useState(""), [copied, setCopied] = useState(false), [now, setNow] = useState(Date.now()), [start] = useState(Date.now);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  useEffect(() => { if (panel === "chat") setSeen(r.chat.length); }, [panel, r.chat.length]);
  const me = r.room.localParticipant, remotes = [...r.room.remoteParticipants.values()], all: Participant[] = [me, ...remotes];
  const sharer = all.find((p) => p.isScreenShareEnabled && p.getTrackPublication(Track.Source.ScreenShare)?.track);
  const withSound = !!sharer?.getTrackPublication(Track.Source.ScreenShareAudio);
  const q = QUALITY[r.quality], elapsed = Math.floor((now - start) / 1000), left = info.endsAt ? Math.ceil((Date.parse(info.endsAt) - now) / 60_000) : null;
  const control = async (action: string, attendeeId?: string) => { setErr(""); try { await api(`/meetings/${info.meetingId}/control`, "POST", { action, attendeeId }); refresh(); } catch (e) { setErr(message(e)); } };
  const canShare = typeof navigator !== "undefined" && !!navigator.mediaDevices && "getDisplayMedia" in navigator.mediaDevices && roleOf(me) !== "GUEST";
  const cols = all.length <= 1 ? "grid-cols-1" : all.length <= 4 ? "grid-cols-2" : all.length <= 9 ? "grid-cols-2 md:grid-cols-3" : "grid-cols-3 md:grid-cols-4";
  const ctl = "relative grid aspect-square min-w-0 max-w-12 flex-1 place-items-center rounded-full bg-navy-700 text-white transition hover:bg-navy-600 sm:max-w-14", pill = "flex items-center gap-2 rounded-full bg-navy-800 px-3 py-1.5 text-xs font-medium sm:text-sm";
  return (
    <div className="dark flex h-dvh [color-scheme:dark] flex-col bg-navy-950 text-white">
      {remotes.map((p) => <Sound key={p.identity} p={p} />)}
      <header className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
        <div className="min-w-0 flex-1"><h1 className="truncate font-display text-lg font-bold">{info.title}</h1><p className="text-xs tabular-nums text-slate-300">{Math.floor(elapsed / 60)}:{String(elapsed % 60).padStart(2, "0")}{left !== null && left <= 5 && <span className="ml-2 text-sun-400">{t("Fin dans")}{" "}{Math.max(left, 0)}{" "}{t("min (limite de l'offre)")}</span>}</p></div>
        <Recording info={info} refresh={refresh} leave={() => void r.leave()} pill={pill} />
        {q && <span className={cn(pill, q.tone)}><q.icon className="h-4 w-4" /><span className="hidden sm:inline">{t(q.label)}</span></span>}
        <button className={cn(pill, r.mode !== "auto" && "text-accent-400")} onClick={() => setNet(true)}><Wifi className="h-4 w-4" />{t("Jigi Lite")}{r.mode !== "auto" && ` ${t("actif")}`}</button>
      </header>
      {r.reconnecting && <p role="alert" className="bg-sun-400 px-4 py-1.5 text-center text-sm font-semibold text-navy-950">{t("Reconnexion en cours…")}</p>}
      {!r.room.canPlaybackAudio && <button className="bg-brand-500 px-4 py-2 text-sm font-semibold" onClick={r.startAudio}>{t("Appuyez ici pour activer le son")}</button>}
      {(r.notice || err) && <p role="alert" className="bg-red-700 px-4 py-1.5 text-center text-sm">{r.notice || err}</p>}
      {info.waiting.length > 0 && <div className="mx-3 mb-2 space-y-2 rounded-xl bg-navy-800 p-3" role="alert"><p className="text-sm font-semibold">{t("Dans la salle d'attente")}</p>{info.waiting.map((w) => <div key={w.id} className="flex items-center gap-2 text-sm"><Avatar name={w.name} photo={info.photos[w.id]} size={30} /><span className="min-w-0 flex-1 truncate">{w.name}{w.guest && <span className="text-xs text-slate-400">{" "}{t("· invité externe")}</span>}</span><button className="btn bg-navy-600 px-3 py-1.5" onClick={() => control("deny", w.id)}>{t("Refuser")}</button><button className="btn-primary px-3 py-1.5" onClick={() => control("admit", w.id)}>{t("Admettre")}</button></div>)}</div>}
      <div className="flex min-h-0 flex-1 gap-3 px-3">
        <div className={cn("min-h-0 min-w-0 flex-1", panel && "hidden md:block")}>
          {sharer ? <div className="flex h-full flex-col gap-2 lg:flex-row"><div className="relative min-h-0 flex-1 rounded-xl bg-black"><Media p={sharer} source={Track.Source.ScreenShare} contain /><span className="absolute left-2 top-2 rounded-md bg-navy-950/75 px-2 py-1 text-xs">{sharer.isLocal ? t("Votre écran") : <>{t("Écran de")}{" "}{sharer.name}</>}{withSound && ` · ${t("avec le son")}`}</span>{sharer.isLocal && !withSound && <p role="status" className="absolute inset-x-2 bottom-2 rounded-md bg-navy-950/85 px-3 py-2 text-xs">{t("Partagé sans le son. Pour l'inclure, relancez le partage avec Chrome ou Edge, choisissez un onglet et activez l'option audio.")}</p>}</div><div className="flex gap-2 overflow-auto lg:w-48 lg:flex-col">{all.map((p) => <Tile key={p.identity} p={p} photo={info.photos[p.identity]} small />)}</div></div>
            : <div className={cn("grid h-full auto-rows-fr gap-2", cols, all.length === 2 && "max-sm:grid-cols-1")}>{all.map((p) => <Tile key={p.identity} p={p} photo={info.photos[p.identity]} />)}</div>}
        </div>
        {panel && <aside className="flex w-full flex-col rounded-xl bg-navy-800 md:w-80" aria-label={panel === "chat" ? t("Discussion de la réunion") : t("Participants")}>
          <div className="flex items-center justify-between border-b border-navy-600 px-4 py-3 font-semibold">{panel === "chat" ? t("Discussion") : t`Participants (${all.length})`}<button onClick={() => setPanel(null)} aria-label={t("Fermer")}><X className="h-5 w-5" /></button></div>
          {panel === "chat" ? <ChatPanel r={r} /> : <>
            <ul className="min-h-0 flex-1 space-y-1 overflow-y-auto p-3">{all.map((p) => <li key={p.identity} className="flex items-center gap-2 py-1 text-sm"><Avatar name={p.name || "?"} photo={info.photos[p.identity]} size={32} /><span className="min-w-0 flex-1 truncate">{p.name}{p.isLocal && ` ${t("(vous)")}`}{roleOf(p) === "HOST" && <span className="block text-xs text-slate-400">{t("Hôte")}</span>}{roleOf(p) === "GUEST" && <span className="block text-xs text-slate-400">{t("Invité externe")}</span>}</span>{p.attributes.main && <Hand className="h-4 w-4 text-sun-400" />}{!p.isMicrophoneEnabled && <MicOff className="h-4 w-4 text-slate-400" />}
              {info.me.isHost && !p.isLocal && roleOf(p) !== "HOST" && <>{roleOf(p) !== "GUEST" && <button className="p-1.5 text-slate-300 hover:text-white" title={t("Nommer co-hôte")} aria-label={t`Nommer ${p.name} co-hôte`} onClick={() => control("cohost", p.identity)}><Shield className="h-4 w-4" /></button>}<button className="p-1.5 text-slate-300 hover:text-red-400" title={t("Exclure")} aria-label={t`Exclure ${p.name}`} onClick={() => control("remove", p.identity)}><UserMinus className="h-4 w-4" /></button></>}</li>)}</ul>
            <div className="space-y-2 border-t border-navy-600 p-3"><button className="btn w-full bg-navy-600" onClick={async () => { try { await navigator.clipboard.writeText(`${location.origin}/r/${code}`); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { setErr(t("Copie refusée par le navigateur.")); } }}><Link2 className="h-4 w-4" />{copied ? t("Lien copié") : t("Copier le lien d'invitation")}</button>
              {info.me.isHost && <><button className="btn w-full bg-navy-600" onClick={() => control(info.locked ? "unlock" : "lock")}>{info.locked ? <><LockOpen className="h-4 w-4" />{t("Déverrouiller la réunion")}</> : <><Lock className="h-4 w-4" />{t("Verrouiller la réunion")}</>}</button><label className="flex items-center gap-2 px-1 text-sm"><input type="checkbox" className="h-4 w-4" checked={info.lobby} onChange={() => control(info.lobby ? "lobby_off" : "lobby_on")} />{t("Salle d'attente pour les invités")}</label></>}</div></>}
        </aside>}
      </div>
      <footer className="flex items-center justify-center gap-1.5 px-3 py-3 sm:gap-3" style={{ paddingBottom: "max(.75rem, env(safe-area-inset-bottom))" }}>
        <button className={cn(ctl, !me.isMicrophoneEnabled && "bg-white text-navy-950 hover:bg-slate-200")} onClick={r.toggleMic} aria-label={me.isMicrophoneEnabled ? t("Couper le micro") : t("Activer le micro")}>{me.isMicrophoneEnabled ? <Mic /> : <MicOff />}</button>
        {!info.audioOnly && <button className={cn(ctl, !me.isCameraEnabled && "bg-white text-navy-950 hover:bg-slate-200")} onClick={r.toggleCam} aria-label={me.isCameraEnabled ? t("Couper la caméra") : t("Activer la caméra")}>{me.isCameraEnabled ? <Video /> : <VideoOff />}</button>}
        {canShare && <button className={cn(ctl, me.isScreenShareEnabled && "bg-brand-500")} onClick={r.toggleScreen} aria-label={me.isScreenShareEnabled ? t("Arrêter le partage") : t("Partager l'écran")}><MonitorUp /></button>}
        <button className={cn(ctl, me.attributes.main && "bg-sun-400 text-navy-950 hover:bg-sun-400")} onClick={r.toggleHand} aria-pressed={!!me.attributes.main} aria-label={t("Lever la main")}><Hand /></button>
        <button className={cn(ctl, panel === "chat" && "bg-brand-500")} onClick={() => setPanel(panel === "chat" ? null : "chat")} aria-label={t("Discussion")}><MessageCircle /><span className="absolute -right-0.5 -top-0.5">{panel !== "chat" && <Badge n={r.chat.length - seen} strong />}</span></button>
        <button className={cn(ctl, panel === "people" && "bg-brand-500")} onClick={() => setPanel(panel === "people" ? null : "people")} aria-label={t("Participants")}><Users /></button>
        <button className="ml-1 grid h-12 w-14 shrink-0 place-items-center rounded-2xl bg-red-600 hover:bg-red-700 sm:h-14 sm:w-16" onClick={() => (info.me.isHost ? setLeaving(true) : void r.leave())} aria-label={t("Quitter")}><PhoneOff /></button>
      </footer>
      {net && <Modal title={t("Jigi Lite")} onClose={() => setNet(false)}><div className="space-y-2">{MODES.map((m) => <label key={m.id} className={cn("flex cursor-pointer items-start gap-3 rounded-xl border p-3 text-sm", r.mode === m.id ? "border-brand-400 bg-tint" : "border-line")}><input type="radio" name="mode" className="mt-0.5 h-4 w-4" checked={r.mode === m.id} onChange={() => r.setMode(m.id)} /><span><b className="font-semibold">{t(m.label)}</b><span className="block text-xs text-ink-muted">{t(m.hint)}</span></span></label>)}</div><p className="mt-4 text-sm">{t("Données utilisées dans cette réunion :")}{" "}<b className="tabular-nums">{t("environ")}{" "}{r.megabytes < 10 ? r.megabytes.toFixed(1).replace(".", ",") : Math.round(r.megabytes)}{" "}{t("Mo")}</b><span className="block text-xs text-ink-muted">{t("Estimation d'après les mesures du navigateur, hors frais techniques du réseau.")}</span></p></Modal>}
      {leaving && <Modal title={t("Quitter la réunion")} onClose={() => setLeaving(false)}><div className="space-y-2"><button className="btn-soft w-full" onClick={() => r.leave()}>{t("Quitter et laisser les autres continuer")}</button><button className="btn-danger w-full" onClick={() => control("end")}>{t("Terminer pour tout le monde")}</button></div></Modal>}
    </div>
  );
}

function ChatPanel({ r }: { r: ReturnType<typeof useRoom> }) {
  const [v, setV] = useState(""), end = useRef<HTMLDivElement>(null);
  useEffect(() => { void end.current?.scrollIntoView({ block: "end" }); }, [r.chat.length]);
  return (<>
    <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4 text-sm"><p className="text-xs text-slate-400">{t("Ces messages disparaissent à la fin de la réunion.")}</p>{r.chat.map((c) => <div key={c.id}><p className="text-xs text-slate-300"><b>{c.own ? t("Vous") : c.name}</b> · {time(new Date(c.at))}</p><p className="whitespace-pre-wrap break-words">{c.text}</p></div>)}<div ref={end} /></div>
    <form className="flex gap-2 border-t border-navy-600 p-3" onSubmit={(e) => { e.preventDefault(); if (v.trim()) { void r.say(v.trim()); setV(""); } }}><input className="field" value={v} onChange={(e) => setV(e.target.value)} maxLength={2000} placeholder={t("Écrire à tous")} aria-label={t("Message à tous")} /><button className="btn-primary px-3" aria-label={t("Envoyer")}><SendHorizontal className="h-5 w-5" /></button></form>
  </>);
}

"use client";
import { WhatsApp } from "@/components/share";
import { ConnectionQuality, Track, type Participant } from "livekit-client";
import { useEffect, useRef, useState } from "react";
import { Hand, Link2, Lock, LockOpen, MessageCircle, Mic, MoreVertical, MicOff, MonitorUp, Pencil, PhoneOff, SendHorizontal, Shield, SignalHigh, SignalLow, SignalMedium, Smile, UserMinus, UserRound, Users, Video, VideoOff, Wifi, X } from "lucide-react";
import { AvatarLook } from "@/components/avatar-look";
import { AvatarPicker } from "@/components/avatar-picker";
import { Avatar, Badge, ErrorNote, Field, Modal } from "@/components/ui";
import { api, message } from "@/lib/api";
import { cn } from "@/lib/cn";
import { time } from "@/lib/format";
import type { RoomInfo } from "@/lib/types";
import { EmojiButton } from "@/components/emoji";
import { readAvatar } from "@/domain/avatar";
import { BlurIcon } from "./blur-icon";
import { REACTIONS, allowed, type Mode, type useRoom } from "./use-room";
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
/** Avatar choisi par la personne, sinon sa photo ou ses initiales. */
const avatarOf = (p: Participant) => (readAvatar(p.attributes.avatar) ? p.attributes.avatar! : null);
function Face({ p, photo, size }: { p: Participant; photo?: string; size: number }) { const code = avatarOf(p); return code ? <AvatarLook plain code={code} className="shrink-0" size={size} /> : <Avatar name={p.name || "?"} photo={photo} size={size} />; }
function Tile({ p, small, photo, blur, pick, rename }: { p: Participant; small?: boolean; photo?: string; /** Sa propre vignette : boutons de flou et d'avatar. */ blur?: { on: boolean; toggle: () => void }; pick: () => void; rename: () => void }) {
  const cam = p.isCameraEnabled && p.getTrackPublication(Track.Source.Camera)?.track, own = cn("absolute right-2 top-2 flex h-9 items-center justify-center gap-1.5 rounded-full text-xs font-semibold", small ? "w-9" : "px-3");
  return (
    <figure data-testid="tile" data-name={p.name} data-video={cam ? "on" : "off"} className={cn("relative min-h-0 overflow-hidden rounded-xl bg-navy-800 outline-2 -outline-offset-2", p.isSpeaking ? "outline outline-accent-400" : "outline-transparent", small && "aspect-video w-40 shrink-0 lg:w-full")}>
      {cam ? <Media p={p} source={Track.Source.Camera} /> : <div className={cn("grid h-full place-items-center", small && "pb-7")}>{avatarOf(p) ? <AvatarLook code={avatarOf(p)!} speaking={p.isSpeaking && p.isMicrophoneEnabled} className={small ? "h-14 w-14" : "h-auto max-h-[72%] w-3/5 max-w-60"} /> : <Avatar name={p.name || "?"} photo={photo} size={small ? 40 : 88} />}</div>}
      {p.attributes.main && <span className="absolute left-2 top-2 grid h-8 w-8 place-items-center rounded-full bg-sun-400 text-navy-950" title={t("Main levée")}><Hand className="h-4 w-4" /><span className="sr-only">{t("Main levée")}</span></span>}
      {cam && p.isLocal && blur && <button onClick={blur.toggle} aria-pressed={blur.on} aria-label={t("Flouter l'arrière-plan")} title={t("Flouter l'arrière-plan")} className={cn(own, blur.on ? "bg-brand-500" : "bg-navy-950/75 hover:bg-navy-700")}><BlurIcon className="h-5 w-5" />{!small && t("Flou")}</button>}
      {!cam && p.isLocal && <button onClick={pick} aria-label={t("Mon avatar")} title={t("Mon avatar")} className={cn(own, "bg-navy-950/75 hover:bg-navy-700")}><UserRound className="h-4 w-4" />{!small && t("Avatar")}</button>}
      <figcaption className="absolute inset-x-2 bottom-2 flex items-center justify-between gap-2 text-xs text-white">{p.isLocal ? <button onClick={rename} aria-label={t("Changer mon nom")} title={t("Changer mon nom")} className="flex min-w-0 items-center gap-1.5 rounded-md bg-navy-950/75 px-2 py-1 hover:bg-navy-700"><span className="truncate">{p.name} {t("(vous)")}</span><Pencil className="h-3 w-3 shrink-0" /></button> : <span className="truncate rounded-md bg-navy-950/75 px-2 py-1">{p.name}</span>}{!p.isMicrophoneEnabled && <span className="rounded-md bg-navy-950/75 p-1"><MicOff className="h-3.5 w-3.5" /><span className="sr-only">{t("Micro coupé")}</span></span>}</figcaption>
    </figure>
  );
}

/** Ce que l'hôte peut faire pour une personne. Il coupe un micro ou une caméra, il ne les allume jamais. */
function Options({ p, info, act }: { p: Participant; info: RoomInfo; act: (action: string) => void }) {
  const role = roleOf(p), given = info.speakers.includes(p.identity);
  const list = [
    p.isMicrophoneEnabled && ["mute", t("Couper son micro"), MicOff], p.isCameraEnabled && ["camera_off", t("Couper sa caméra"), VideoOff], p.isScreenShareEnabled && ["stop_share", t("Arrêter son partage"), MonitorUp],
    !info.micsOpen && role !== "COHOST" && [given ? "unspeak" : "speak", given ? t("Retirer la parole") : t("Donner la parole"), Mic], role !== "GUEST" && role !== "COHOST" && ["cohost", t("Nommer co-hôte"), Shield], ["remove", t("Exclure"), UserMinus],
  ].filter((x) => !!x) as [string, string, typeof Mic][];
  return <div className="flex w-full flex-col rounded-lg bg-navy-700 p-1">{list.map(([a, label, Icon]) => <button key={a} className={cn("flex items-center gap-2 rounded-md px-3 py-2 text-left hover:bg-navy-600", a === "remove" && "text-red-300")} onClick={() => act(a)}><Icon className="h-4 w-4" />{label}</button>)}</div>;
}

/** Un onglet partagé se revoit sans risque. Un écran entier, ou un téléphone, montrerait la réunion dans la réunion, à l'infini. */
function Shared({ p, sound, stop }: { p: Participant; sound: boolean; stop: () => void }) {
  const track = p.getTrackPublication(Track.Source.ScreenShare)?.track?.mediaStreamTrack, tab = track?.getSettings().displaySurface === "browser", [phone, setPhone] = useState(false);
  useEffect(() => setPhone(matchMedia("(pointer: coarse)").matches), []);
  const note = !sound && <p role="status" className={cn("rounded-md px-3 py-2 text-xs", tab ? "absolute inset-x-2 bottom-2 bg-navy-950/85" : "max-w-sm text-slate-300")}>{phone ? t("Le son du téléphone n'est pas partagé. Votre micro reste disponible.") : t("Partagé sans le son. Pour l'inclure, relancez le partage avec Chrome ou Edge, choisissez un onglet et activez l'option audio.")}</p>;
  if (tab) return <><Media p={p} source={Track.Source.ScreenShare} contain />{note}</>;
  return <div data-testid="own-screen" className="flex h-full flex-col items-center justify-center gap-3 overflow-y-auto rounded-xl bg-navy-800 p-4 pt-10 text-center"><span className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-brand-500"><MonitorUp className="h-7 w-7" /></span><p className="font-display text-lg font-bold">{t("Vous partagez votre écran")}</p><p className="max-w-sm text-sm text-slate-300">{t("Ouvrez ce que vous voulez montrer : les autres participants le voient.")}</p>{note}<button className="btn bg-white text-navy-950 hover:bg-slate-200" onClick={stop}>{t("Arrêter de partager")}</button></div>;
}

export function Stage({ r, info, code, refresh }: { r: ReturnType<typeof useRoom>; info: RoomInfo; code: string; refresh: () => void }) {
  const [panel, setPanel] = useState<"people" | "chat" | null>(null), [net, setNet] = useState(false), [leaving, setLeaving] = useState(false), [seen, setSeen] = useState(0), [err, setErr] = useState(""), [copied, setCopied] = useState(false), [react, setReact] = useState(false), [open, setOpen] = useState(""), [picking, setPicking] = useState(false), [naming, setNaming] = useState(false), [now, setNow] = useState(Date.now()), [start] = useState(Date.now);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  useEffect(() => { if (panel === "chat") setSeen(r.chat.length); }, [panel, r.chat.length]);
  const me = r.room.localParticipant, remotes = [...r.room.remoteParticipants.values()], all: Participant[] = [me, ...remotes];
  const sharer = all.find((p) => p.isScreenShareEnabled && p.getTrackPublication(Track.Source.ScreenShare)?.track);
  const withSound = !!sharer?.getTrackPublication(Track.Source.ScreenShareAudio);
  const q = QUALITY[r.quality], elapsed = Math.floor((now - start) / 1000), left = info.endsAt ? Math.ceil((Date.parse(info.endsAt) - now) / 60_000) : null;
  const control = async (action: string, attendeeId?: string) => { setErr(""); try { await api(`/meetings/${info.meetingId}/control`, "POST", { action, attendeeId }); refresh(); return true; } catch (e) { setErr(message(e)); return false; } };
  // La case suit le doigt sans attendre le serveur, et les demandes partent dans l'ordre : deux appuis rapprochés comptent tous les deux.
  const [wish, setWish] = useState<{ mics?: boolean; share?: boolean }>({}), queue = useRef<Promise<unknown>>(Promise.resolve());
  useEffect(() => setWish({}), [info.micsOpen, info.shareOpen]);
  const permit = (k: "mics" | "share", on: boolean) => { setWish((w) => ({ ...w, [k]: on })); queue.current = queue.current.then(() => control(`${k}_${on ? "open" : "closed"}`)).then((ok) => { if (!ok) setWish({}); }); };
  const canShare = typeof navigator !== "undefined" && !!navigator.mediaDevices && "getDisplayMedia" in navigator.mediaDevices && allowed(r.room, Track.Source.ScreenShare), canSpeak = allowed(r.room, Track.Source.Microphone), hands = all.some((p) => p.attributes.main);
  const blur = r.canBlur ? { on: r.blur, toggle: () => void r.toggleBlur() } : undefined;
  const cols = all.length <= 1 ? "grid-cols-1" : all.length <= 4 ? "grid-cols-2" : all.length <= 9 ? "grid-cols-2 md:grid-cols-3" : "grid-cols-3 md:grid-cols-4";
  const ctl = "relative grid aspect-square min-w-0 max-w-12 flex-1 place-items-center max-sm:[&_svg]:h-5 max-sm:[&_svg]:w-5 rounded-full bg-navy-700 text-white transition hover:bg-navy-600 sm:max-w-14", pill = "flex items-center gap-2 rounded-full bg-navy-800 px-3 py-1.5 text-xs font-medium sm:text-sm";
  return (
    <div className="dark relative flex h-dvh [color-scheme:dark] flex-col bg-navy-950 text-white">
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
          {sharer ? <div className="flex h-full flex-col gap-2 lg:flex-row"><div className="relative min-h-0 flex-1 rounded-xl bg-black">{sharer.isLocal ? <Shared p={sharer} sound={withSound} stop={() => void r.toggleScreen()} /> : <Media p={sharer} source={Track.Source.ScreenShare} contain />}<span className="absolute left-2 top-2 rounded-md bg-navy-950/75 px-2 py-1 text-xs">{sharer.isLocal ? t("Votre écran") : <>{t("Écran de")}{" "}{sharer.name}</>}{withSound && ` · ${t("avec le son")}`}</span></div><div className="flex shrink-0 gap-2 overflow-auto lg:w-48 lg:flex-col">{all.map((p) => <Tile key={p.identity} p={p} photo={info.photos[p.identity]} blur={blur} pick={() => setPicking(true)} rename={() => setNaming(true)} small />)}</div></div>
            : <div className={cn("grid h-full auto-rows-fr gap-2", cols, all.length === 2 && "max-sm:grid-cols-1")}>{all.map((p) => <Tile key={p.identity} p={p} photo={info.photos[p.identity]} blur={blur} pick={() => setPicking(true)} rename={() => setNaming(true)} />)}</div>}
        </div>
        {panel && <aside className="flex w-full flex-col rounded-xl bg-navy-800 md:w-80" aria-label={panel === "chat" ? t("Discussion de la réunion") : t("Participants")}>
          <div className="flex items-center justify-between border-b border-navy-600 px-4 py-3 font-semibold">{panel === "chat" ? t("Discussion") : t`Participants (${all.length})`}<button onClick={() => setPanel(null)} aria-label={t("Fermer")}><X className="h-5 w-5" /></button></div>
          {panel === "chat" ? <ChatPanel r={r} /> : <>
            {info.me.isHost && remotes.length > 0 && <div className="flex gap-2 border-b border-navy-600 p-3"><button className="btn flex-1 bg-navy-600 px-2" onClick={() => control("mute_all")}><MicOff className="h-4 w-4 shrink-0" />{t("Couper tous les micros")}</button>{hands && <button className="btn bg-navy-600 px-2" onClick={() => control("lower_hands")}><Hand className="h-4 w-4" />{t("Baisser les mains")}</button>}</div>}
            <ul className="min-h-0 flex-1 space-y-1 overflow-y-auto p-3">{all.map((p) => <li key={p.identity} className="flex flex-wrap items-center gap-2 py-1 text-sm"><Face p={p} photo={info.photos[p.identity]} size={32} /><span className="min-w-0 flex-1 truncate">{p.name}{p.isLocal && ` ${t("(vous)")}`}{roleOf(p) === "HOST" && <span className="block text-xs text-slate-400">{t("Hôte")}</span>}{roleOf(p) === "COHOST" && <span className="block text-xs text-slate-400">{t("Co-hôte")}</span>}{roleOf(p) === "GUEST" && <span className="block text-xs text-slate-400">{t("Invité externe")}</span>}</span>{p.isLocal && <button className="p-1.5 text-slate-300 hover:text-white" aria-label={t("Changer mon nom")} onClick={() => setNaming(true)}><Pencil className="h-4 w-4" /></button>}{p.attributes.main && <Hand className="h-4 w-4 text-sun-400" />}{!p.isMicrophoneEnabled && <MicOff className="h-4 w-4 text-slate-400" />}
              {info.me.isHost && !p.isLocal && roleOf(p) !== "HOST" && <><button className="p-1.5 text-slate-300 hover:text-white" aria-expanded={open === p.identity} aria-label={t`Options pour ${p.name}`} onClick={() => setOpen(open === p.identity ? "" : p.identity)}><MoreVertical className="h-4 w-4" /></button>{open === p.identity && <Options p={p} info={info} act={(a) => { setOpen(""); void control(a, p.identity); }} />}</>}</li>)}</ul>
            <div className="space-y-2 border-t border-navy-600 p-3"><button className="btn w-full bg-navy-600" onClick={async () => { try { await navigator.clipboard.writeText(`${location.origin}/r/${code}`); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { setErr(t("Copie refusée par le navigateur.")); } }}><Link2 className="h-4 w-4" />{copied ? t("Lien copié") : t("Copier le lien d'invitation")}</button><WhatsApp className="btn w-full bg-navy-600" url={`${location.origin}/r/${code}`} text={t`Rejoignez ma réunion Jigi : ${info.title}`} />
              {info.me.isHost && <><button className="btn w-full bg-navy-600" onClick={() => control(info.locked ? "unlock" : "lock")}>{info.locked ? <><LockOpen className="h-4 w-4" />{t("Déverrouiller la réunion")}</> : <><Lock className="h-4 w-4" />{t("Verrouiller la réunion")}</>}</button><label className="flex items-center gap-2 px-1 text-sm"><input type="checkbox" className="h-4 w-4" checked={wish.mics ?? info.micsOpen} onChange={(e) => permit("mics", e.target.checked)} />{t("Chacun peut activer son micro")}</label><label className="flex items-center gap-2 px-1 text-sm"><input type="checkbox" className="h-4 w-4" checked={wish.share ?? info.shareOpen} onChange={(e) => permit("share", e.target.checked)} />{t("Les collègues peuvent partager leur écran")}</label><label className="flex items-center gap-2 px-1 text-sm"><input type="checkbox" className="h-4 w-4" checked={info.lobby} onChange={() => control(info.lobby ? "lobby_off" : "lobby_on")} />{t("Salle d'attente pour les invités")}</label></>}</div></>}
        </aside>}
      </div>
      <div aria-live="polite" className="pointer-events-none absolute bottom-36 left-4 z-20 w-1/2 max-w-xs">{r.reactions.map((x) => <span key={x.id} data-testid="reaction" className="reaction absolute bottom-0 flex flex-col items-center gap-1" style={{ left: `${x.left}%` }}><span className="text-4xl drop-shadow-lg">{x.emoji}</span><span className="max-w-32 truncate rounded-md bg-navy-950/85 px-2 py-0.5 text-xs">{x.name}</span></span>)}</div>
      {react && <div role="group" aria-label={t("Réactions")} className="mx-auto mt-2 flex items-center gap-1 rounded-full bg-navy-700 px-2 py-1">{REACTIONS.map((e) => <button key={e} className="grid h-10 w-10 place-items-center rounded-full text-2xl hover:bg-navy-600" aria-label={t`Réagir ${e}`} onClick={() => void r.react(e)}>{e}</button>)}</div>}
      <footer className="flex items-center justify-center gap-1 px-2 py-3 sm:gap-3" style={{ paddingBottom: "max(.75rem, env(safe-area-inset-bottom))" }}>
        <button className={cn(ctl, !canSpeak ? "opacity-50" : !me.isMicrophoneEnabled && "bg-white text-navy-950 hover:bg-slate-200")} aria-disabled={!canSpeak} onClick={() => void r.toggleMic()} aria-label={me.isMicrophoneEnabled ? t("Couper le micro") : t("Activer le micro")}>{me.isMicrophoneEnabled ? <Mic /> : <MicOff />}</button>
        {!info.audioOnly && <button className={cn(ctl, !me.isCameraEnabled && "bg-white text-navy-950 hover:bg-slate-200")} onClick={r.toggleCam} aria-label={me.isCameraEnabled ? t("Couper la caméra") : t("Activer la caméra")}>{me.isCameraEnabled ? <Video /> : <VideoOff />}</button>}
        {canShare && <button className={cn(ctl, me.isScreenShareEnabled && "bg-brand-500")} onClick={r.toggleScreen} aria-label={me.isScreenShareEnabled ? t("Arrêter le partage") : t("Partager l'écran")}><MonitorUp /></button>}
        <button className={cn(ctl, me.attributes.main && "bg-sun-400 text-navy-950 hover:bg-sun-400")} onClick={r.toggleHand} aria-pressed={!!me.attributes.main} aria-label={t("Lever la main")}><Hand /></button>
        <button className={cn(ctl, react && "bg-brand-500")} onClick={() => setReact(!react)} aria-expanded={react} aria-label={t("Réactions")}><Smile /></button>
        <button className={cn(ctl, panel === "chat" && "bg-brand-500")} onClick={() => setPanel(panel === "chat" ? null : "chat")} aria-label={t("Discussion")}><MessageCircle /><span className="absolute -right-0.5 -top-0.5">{panel !== "chat" && <Badge n={r.chat.length - seen} strong />}</span></button>
        <button className={cn(ctl, panel === "people" && "bg-brand-500")} onClick={() => setPanel(panel === "people" ? null : "people")} aria-label={t("Participants")}><Users /></button>
        <button className="ml-1 grid h-12 w-14 shrink-0 place-items-center rounded-2xl bg-red-600 hover:bg-red-700 sm:h-14 sm:w-16" onClick={() => (info.me.isHost ? setLeaving(true) : void r.leave())} aria-label={t("Quitter")}><PhoneOff /></button>
      </footer>
      {naming && <Rename code={code} name={me.name ?? ""} member={!!info.me.memberName} onClose={() => setNaming(false)} />}
      {picking && <AvatarPicker value={avatarOf(me)} member={!!info.me.memberName} onClose={() => setPicking(false)} onDone={(v) => { setPicking(false); void r.setAvatar(v); }} />}
      {net && <Modal title={t("Jigi Lite")} onClose={() => setNet(false)}><div className="space-y-2">{MODES.map((m) => <label key={m.id} className={cn("flex cursor-pointer items-start gap-3 rounded-xl border p-3 text-sm", r.mode === m.id ? "border-brand-400 bg-tint" : "border-line")}><input type="radio" name="mode" className="mt-0.5 h-4 w-4" checked={r.mode === m.id} onChange={() => r.setMode(m.id)} /><span><b className="font-semibold">{t(m.label)}</b><span className="block text-xs text-ink-muted">{t(m.hint)}</span></span></label>)}</div><p className="mt-4 text-sm">{t("Données utilisées dans cette réunion :")}{" "}<b className="tabular-nums">{t("environ")}{" "}{r.megabytes < 10 ? r.megabytes.toFixed(1).replace(".", ",") : Math.round(r.megabytes)}{" "}{t("Mo")}</b><span className="block text-xs text-ink-muted">{t("Estimation d'après les mesures du navigateur, hors frais techniques du réseau.")}</span></p></Modal>}
      {leaving && <Modal title={t("Quitter la réunion")} onClose={() => setLeaving(false)}><div className="space-y-2"><button className="btn-soft w-full" onClick={() => r.leave()}>{t("Quitter et laisser les autres continuer")}</button><button className="btn-danger w-full" onClick={() => control("end")}>{t("Terminer pour tout le monde")}</button></div></Modal>}
    </div>
  );
}

/** Nom porté dans cette réunion seulement. */
function Rename({ code, name, member, onClose }: { code: string; name: string; member: boolean; onClose: () => void }) {
  const [v, setV] = useState(name), [busy, setBusy] = useState(false), [error, setError] = useState("");
  return <Modal title={t("Changer mon nom")} onClose={onClose}><form className="space-y-4" onSubmit={async (e) => { e.preventDefault(); setBusy(true); setError(""); try { await api(`/rooms/${code}`, "PATCH", { name: v }); if (!member) try { localStorage.setItem("jigi-guest-name", v.trim()); } catch { /* stockage refusé */ } onClose(); } catch (x) { setError(message(x)); setBusy(false); } }}>
    <Field label={t("Votre nom")} hint={member ? t("Pour cette réunion seulement. Pour le changer partout, allez dans Paramètres.") : t("Visible de tous les participants.")}><input className="field" value={v} onChange={(e) => setV(e.target.value)} required minLength={2} maxLength={60} autoFocus /></Field>
    <ErrorNote>{error}</ErrorNote><button className="btn-primary w-full" disabled={busy || !v.trim() || v.trim() === name}>{t("Enregistrer")}</button></form></Modal>;
}

function ChatPanel({ r }: { r: ReturnType<typeof useRoom> }) {
  const [v, setV] = useState(""), [busy, setBusy] = useState(false), end = useRef<HTMLDivElement>(null), box = useRef<HTMLInputElement>(null);
  useEffect(() => { void end.current?.scrollIntoView({ block: "end" }); }, [r.chat.length]);
  return (<>
    <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4 text-sm"><p className="text-xs text-slate-400">{t("Les messages sont conservés avec la réunion.")}</p>{r.chat.map((c) => <div key={c.id}><p className="text-xs text-slate-300"><b>{c.own ? t("Vous") : c.name}</b> · {time(new Date(c.at))}</p><p className="whitespace-pre-wrap break-words">{c.text}</p></div>)}<div ref={end} /></div>
    <form className="flex gap-2 border-t border-navy-600 p-3" onSubmit={async (e) => { e.preventDefault(); const text = v.trim(); if (!text || busy) return; setBusy(true); if (await r.say(text)) setV(""); setBusy(false); }}><div className="relative min-w-0 flex-1"><input ref={box} className="field pr-11" value={v} onChange={(e) => setV(e.target.value)} maxLength={2000} placeholder={t("Écrire à tous")} aria-label={t("Message à tous")} /><EmojiButton box={box} value={v} max={2000} onChange={setV} className="md:-bottom-0.5" /></div><button className="btn-primary px-3" disabled={busy} aria-label={t("Envoyer")}><SendHorizontal className="h-5 w-5" /></button></form>
  </>);
}

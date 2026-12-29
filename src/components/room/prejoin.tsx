"use client";
import { useEffect, useRef, useState } from "react";
import { Mic, MicOff, UserRound, Video, VideoOff } from "lucide-react";
import { ErrorNote, OrgLogo } from "@/components/ui";
import { Logo } from "@/components/logo";
import { cn } from "@/lib/cn";
import { range } from "@/lib/format";
import type { RoomInfo } from "@/lib/types";
import { saverOn } from "@/lib/saver";
import type { Mode } from "./use-room";
import { LocalVideoTrack } from "livekit-client";
import { AvatarLook } from "@/components/avatar-look";
import { AvatarPicker, guestAvatar } from "@/components/avatar-picker";
import { BlurIcon } from "./blur-icon";
import { blurSupported, blurWanted, rememberBlur, setBlur } from "./blur";
import { LangSwitch } from "@/components/auth/lang";
import { t } from "@/lib/i18n";

export interface Choice { name: string; mic: boolean; cam: boolean; mode: Mode; blur: boolean; avatar: string | null; micId?: string; camId?: string }

export function Prejoin({ info, logo, busy, error, onJoin }: { info: RoomInfo; logo: string | null; busy: boolean; error: string; onJoin: (c: Choice) => void }) {
  const [name, setName] = useState(""), [mic, setMic] = useState(true), [cam, setCam] = useState(!info.audioOnly), [lite, setLite] = useState(false), [warn, setWarn] = useState(""), [devices, setDevices] = useState<MediaDeviceInfo[]>([]), [micId, setMicId] = useState<string>(), [camId, setCamId] = useState<string>();
  const member = !!info.me.memberName, [avatar, setAvatar] = useState(info.me.avatar), [picking, setPicking] = useState(false);
  useEffect(() => { if (!member) setAvatar(guestAvatar()); }, [member]);
  /** L'explication reste affichée quand l'aperçu redémarre sans flou. */
  const keep = useRef(false);
  const video = useRef<HTMLVideoElement>(null), [level, setLevel] = useState(0), [canBlur, setCanBlur] = useState(false), [blur, setBlurOn] = useState(false), [preparing, setPreparing] = useState(false);
  useEffect(() => { void blurSupported().then((ok) => { setCanBlur(ok); setBlurOn(ok && blurWanted()); }); }, []);
  useEffect(() => { try { setName(localStorage.getItem("jigi-guest-name") ?? ""); if (saverOn()) setLite(true); const c = (navigator as { connection?: { saveData?: boolean; effectiveType?: string } }).connection; if (c?.saveData || /2g|3g/.test(c?.effectiveType ?? "")) { setLite(true); setCam(false); } } catch { /* stockage refusé */ } }, []);
  useEffect(() => {
    let stream: MediaStream | null = null, track: LocalVideoTrack | null = null, off = false, ctx: AudioContext | null = null, timer: ReturnType<typeof setInterval> | undefined;
    if (!mic && !cam) { setLevel(0); return; }
    if (!navigator.mediaDevices?.getUserMedia) { setWarn(t("Ce navigateur ne permet pas les appels. Utilisez une version récente de Chrome, Edge, Firefox ou Safari.")); return; }
    navigator.mediaDevices.getUserMedia({ audio: mic ? { deviceId: micId } : false, video: cam ? { deviceId: camId, width: 640, height: 360 } : false }).then(async (s) => {
      if (off) { s.getTracks().forEach((t) => t.stop()); return; }
      stream = s; if (!keep.current) setWarn(""); keep.current = false; setDevices(await navigator.mediaDevices.enumerateDevices());
      if (video.current) video.current.srcObject = cam ? s : null;
      if (cam && blur) {
        // Aperçu flouté comme le verront les autres (image normale, visible de soi seul, le temps de la préparation) ; en cas d'échec, on le dit et on revient à l'image normale.
        setPreparing(true); track = new LocalVideoTrack(s.getVideoTracks()[0]!, undefined, true);
        try { await setBlur(track, true, () => { if (off) return; keep.current = true; setBlurOn(false); rememberBlur(false); setWarn(t("Flou arrêté : cet appareil est trop lent pour le garder fluide.")); }); if (!off && video.current) track.attach(video.current); } catch { if (!off) { keep.current = true; setBlurOn(false); rememberBlur(false); setWarn(t("Le flou n'est pas possible sur cet appareil.")); } }
        setPreparing(false); if (off) { track.stop(); return; }
      }
      if (mic) { ctx = new AudioContext(); const a = ctx.createAnalyser(); a.fftSize = 256; ctx.createMediaStreamSource(s).connect(a); const buf = new Uint8Array(a.frequencyBinCount); timer = setInterval(() => { a.getByteFrequencyData(buf); setLevel(Math.min(1, buf.reduce((n, x) => n + x, 0) / buf.length / 60)); }, 120); }
    }, (e: Error) => { setPreparing(false); if (!off) setWarn(e.name === "NotAllowedError" ? t("Le navigateur bloque le micro ou la caméra. Autorisez-les, ou rejoignez sans.") : t("Micro ou caméra introuvable. Vous pouvez rejoindre et écouter.")); });
    return () => { off = true; clearInterval(timer); void ctx?.close(); track?.stop(); stream?.getTracks().forEach((t) => t.stop()); };
  }, [mic, cam, micId, camId, blur]);
  const pickers = (kind: MediaDeviceKind) => devices.filter((d) => d.kind === kind && d.deviceId);
  const round = "grid h-12 w-12 place-items-center rounded-full text-white transition";
  return (
    <main className="min-h-dvh bg-canvas p-5 md:p-10"><Logo />
      <div className="mx-auto mt-8 grid max-w-5xl gap-8 md:mt-14 md:grid-cols-[3fr_2fr] md:items-center">
        <div className="relative aspect-video overflow-hidden rounded-2xl bg-navy-900">
          {cam ? <video ref={video} autoPlay playsInline muted className="h-full w-full -scale-x-100 object-cover" /> : <div className="grid h-full place-items-center pb-16 pt-3 text-slate-300">{avatar ? <AvatarLook code={avatar} speaking={mic && level > 0.12} className="h-28 w-28 sm:h-48 sm:w-48" /> : <p>{t("Caméra coupée")}</p>}<button type="button" className="absolute right-2 top-2 flex items-center gap-2 rounded-full bg-navy-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-navy-600" onClick={() => setPicking(true)}><UserRound className="h-4 w-4" />{avatar ? t("Avatar") : t("Choisir un avatar")}</button></div>}
          <div className="absolute inset-x-0 bottom-4 flex items-center justify-center gap-3">
            <button onClick={() => setMic(!mic)} className={cn(round, mic ? "bg-navy-700" : "bg-red-600")} aria-label={mic ? t("Couper le micro") : t("Activer le micro")} style={mic ? { boxShadow: `0 0 0 ${Math.round(level * 8)}px rgb(0 199 129 / .5)` } : undefined}>{mic ? <Mic /> : <MicOff />}</button>
            {!info.audioOnly && <button onClick={() => setCam(!cam)} className={cn(round, cam ? "bg-navy-700" : "bg-red-600")} aria-label={cam ? t("Couper la caméra") : t("Activer la caméra")}>{cam ? <Video /> : <VideoOff />}</button>}
          </div>
        </div>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); try { if (name) localStorage.setItem("jigi-guest-name", name); } catch { /* stockage refusé */ } onJoin({ name, mic, cam, mode: lite ? (cam ? "eco" : "audio") : info.audioOnly ? "audio" : "auto", blur, avatar, micId, camId }); }}>
          <div>{logo && <OrgLogo src={logo} className="mb-4 h-16 max-w-40 border border-line p-1.5" />}<h1 className="font-display text-2xl font-bold">{info.title}</h1><p className="mt-1 text-sm text-ink-muted">{info.kind === "SCHEDULED" ? range(info.startAt, 0).replace(/ – .*/, "") + " · " : ""}{t("Organisé par")}{" "}{info.hostName}, {info.org}</p></div>
          {info.me.memberName ? <p className="text-sm">{t("Vous entrez en tant que")}{" "}<b>{info.me.memberName}</b>.</p> : <label className="block text-sm font-medium">{t("Votre nom")}<input className="field mt-1.5" value={name} onChange={(e) => setName(e.target.value)} required minLength={2} maxLength={60} autoComplete="name" /></label>}
          {([["audioinput", t("Micro"), micId, setMicId], ["videoinput", t("Caméra"), camId, setCamId]] as const).map(([kind, label, value, set]) => pickers(kind).length > 1 && <label key={kind} className="block text-sm font-medium">{label}<select className="field mt-1.5" value={value ?? ""} onChange={(e) => set(e.target.value)}>{pickers(kind).map((d) => <option key={d.deviceId} value={d.deviceId}>{d.label || label}</option>)}</select></label>)}
          <label className="card flex items-start gap-3 p-3 text-sm"><input type="checkbox" className="mt-0.5 h-4 w-4" checked={lite} onChange={(e) => setLite(e.target.checked)} /><span><b className="font-semibold">{t("Jigi Lite")}</b><span className="block text-xs text-ink-muted">{t("Priorité à la voix et vidéo réduite, pour un réseau lent ou un forfait limité.")}</span></span></label>
          {canBlur && cam && <label className="card flex items-start gap-3 p-3 text-sm"><input type="checkbox" className="mt-0.5 h-4 w-4" checked={blur} disabled={preparing} onChange={(e) => { setBlurOn(e.target.checked); setPreparing(e.target.checked); rememberBlur(e.target.checked); }} /><BlurIcon className="h-5 w-5 shrink-0 text-link" /><span><b className="font-semibold">{t("Flouter l'arrière-plan")}</b><span className="block text-xs text-ink-muted">{preparing ? t("Préparation du flou…") : t("Calculé sur votre appareil, sans rien envoyer ailleurs. Consomme plus de batterie.")}</span></span></label>}
          {info.recording && <p role="status" className="rounded-lg bg-red-500/10 px-3 py-2 text-sm font-medium">{t("Cette réunion est enregistrée. En la rejoignant, vous serez enregistré aussi.")}</p>}
          {warn && <p role="status" className="rounded-lg bg-amber-500/15 px-3 py-2 text-sm">{warn}</p>}<ErrorNote>{error}</ErrorNote>
          <button className="btn-primary w-full py-3 text-base" disabled={busy || !info.mediaReady}>{busy ? t("Connexion…") : info.me.isHost && info.state === "SCHEDULED" ? t("Démarrer") : t("Rejoindre")}</button>
          {!info.mediaReady && <p className="text-sm text-ink-muted">{t("Le service vidéo n'est pas encore configuré sur cet espace.")}</p>}
          {!info.me.memberName && <LangSwitch />}
        </form>
      </div>
      {picking && <AvatarPicker value={avatar} member={member} onClose={() => setPicking(false)} onDone={(v) => { setAvatar(v); setPicking(false); }} />}
    </main>
  );
}

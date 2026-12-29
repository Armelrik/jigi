"use client";
import { ConnectionQuality, ConnectionState, DisconnectReason, Room, RoomEvent, Track, VideoPresets, VideoQuality, AudioPresets, type LocalVideoTrack, type RemoteTrackPublication } from "livekit-client";
import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { api } from "@/lib/api";
import { t } from "@/lib/i18n";
import type { RoomMessage } from "@/lib/types";
import { capStep } from "@/domain/data-saver";
import { countUsage, saverPrefs } from "@/lib/saver";
import { blurSupported, blurWanted, createBlur, rememberBlur, setBlur } from "./blur";

/** auto : qualité adaptée au réseau · eco : 360p au plus · audio : aucune vidéo reçue ni envoyée. */
export type Mode = "auto" | "eco" | "audio";
export interface ChatLine { id: string; name: string; text: string; at: number; own: boolean }
export const REACTIONS = ["👍", "❤️", "👏", "😂", "😮", "🎉"];
export interface Reaction { id: string; name: string; emoji: string; left: number }
export type Ending = "left" | "removed" | "ended" | "duplicate" | "lost";

function applyMode(room: Room, mode: Mode) {
  for (const p of room.remoteParticipants.values()) for (const pub of p.trackPublications.values() as Iterable<RemoteTrackPublication>) {
    if (pub.source !== Track.Source.Camera) continue; // la voix et l'écran partagé restent prioritaires
    pub.setSubscribed(mode !== "audio");
    if (mode !== "audio") pub.setVideoQuality(mode === "eco" ? VideoQuality.LOW : VideoQuality.HIGH);
  }
}

/**
 * Écran partagé avec son : tel quel (musique, vidéo), sans les filtres prévus pour la voix. Le son de tout l'ordinateur
 * n'est proposé que si le navigateur sait en retirer la réunion elle-même : sinon chacun s'entendrait en écho.
 */
function screenOptions() {
  const own = "restrictOwnAudio" in navigator.mediaDevices.getSupportedConstraints();
  return { audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 2, ...(own ? { restrictOwnAudio: true } : {}) }, systemAudio: own ? "include" : "exclude", surfaceSwitching: "include", selfBrowserSurface: "exclude" } as const;
}
const SCREEN_SOUND = { audioPreset: AudioPresets.musicStereo, dtx: false, red: false, forceStereo: true };

/** Droit laissé par l'hôte de publier cette source. */
export const allowed = (room: Room, source: Track.Source) => { const p = room.localParticipant.permissions; return !p || (p.canPublish && (!p.canPublishSources.length || p.canPublishSources.includes(Track.sourceToProto(source)))); };
const TOLD: Record<string, string> = { mic: "L'hôte a coupé votre micro.", camera: "L'hôte a coupé votre caméra.", share: "L'hôte a arrêté votre partage d'écran." };
const line = (m: RoomMessage): ChatLine => ({ ...m, at: Date.parse(m.at) });

export function useRoom(code: string, onEnd: (why: Ending) => void) {
  const [room] = useState(() => new Room({
    // Les vidéos non visibles sont suspendues et leur définition suit la taille affichée.
    adaptiveStream: true, dynacast: true, disconnectOnPageLeave: true,
    videoCaptureDefaults: { resolution: VideoPresets.h720.resolution },
    publishDefaults: { simulcast: true, videoSimulcastLayers: [VideoPresets.h180, VideoPresets.h360], audioPreset: AudioPresets.speech, dtx: true, red: true, stopMicTrackOnMute: false },
  }));
  const [, render] = useReducer((n: number) => n + 1, 0), [mode, setModeState] = useState<Mode>("auto"), [chat, setChat] = useState<ChatLine[]>([]), [megabytes, setMegabytes] = useState(0), [notice, setNotice] = useState(""), [reactions, setReactions] = useState<Reaction[]>([]), reacted = useRef(0), [blur, setBlurState] = useState(false), [canBlur, setCanBlur] = useState(false), blurRef = useRef(false);
  const modeRef = useRef<Mode>("auto"), end = useRef(onEnd), modes = useRef<(m: Mode) => void>(() => {}); end.current = onEnd;

  /** Réaction passagère : affichée quatre secondes, jamais gardée. */
  const show = useCallback((name: string, emoji: string) => { const id = crypto.randomUUID(); setReactions((l) => [...l.slice(-11), { id, name, emoji, left: Math.round(Math.random() * 40) }]); setTimeout(() => setReactions((l) => l.filter((x) => x.id !== id)), 4000); }, []);

  // La discussion gardée par le serveur fait foi : elle rend aussi ce qui a été écrit avant l'arrivée ou pendant une coupure.
  const loadChat = useCallback(async () => { try { const saved = (await api<RoomMessage[]>(`/rooms/${code}/messages`)).map(line), ids = new Set(saved.map((m) => m.id)); setChat((c) => [...saved, ...c.filter((m) => !ids.has(m.id))].sort((a, b) => a.at - b.at)); } catch { /* prochaine connexion */ } }, [code]);
  const tell = useCallback((text: string) => { setNotice(text); setTimeout(() => setNotice((n) => (n === text ? "" : n)), 6000); }, []);

  useEffect(() => {
    const refresh = () => render();
    const redraw = [RoomEvent.ParticipantConnected, RoomEvent.ParticipantDisconnected, RoomEvent.TrackSubscribed, RoomEvent.TrackUnsubscribed, RoomEvent.TrackMuted, RoomEvent.TrackUnmuted, RoomEvent.LocalTrackPublished, RoomEvent.LocalTrackUnpublished, RoomEvent.ActiveSpeakersChanged, RoomEvent.ConnectionStateChanged, RoomEvent.ConnectionQualityChanged, RoomEvent.ParticipantAttributesChanged, RoomEvent.ParticipantNameChanged, RoomEvent.AudioPlaybackStatusChanged, RoomEvent.ParticipantPermissionsChanged] as const;
    redraw.forEach((e) => room.on(e, refresh));
    room.on(RoomEvent.TrackPublished, () => applyMode(room, modeRef.current));
    room.on(RoomEvent.MediaDevicesError, () => setNotice(t("Micro ou caméra inaccessible. Vérifiez les autorisations du navigateur.")));
    room.on(RoomEvent.DataReceived, (data, p, _k, topic) => {
      const text = new TextDecoder().decode(data).slice(0, 9000);
      // Sans expéditeur, le message vient du serveur : c'est une commande de l'hôte.
      if (!p) { if (topic === "host" && TOLD[text]) { tell(t(TOLD[text])); if (text === "share") void room.localParticipant.setScreenShareEnabled(false).then(refresh); } return; }
      if (topic === "reaction" && REACTIONS.includes(text)) show(p.name || "Invité", text);
      if (topic !== "message") return;
      try { const m = JSON.parse(text) as { id: string; text: string }; if (typeof m.id === "string" && typeof m.text === "string") setChat((c) => (c.some((x) => x.id === m.id) ? c : [...c.slice(-999), { id: m.id, name: p.name || t("Invité"), text: m.text.slice(0, 2000), at: Date.now(), own: false }])); } catch { /* message illisible */ }
    });
    room.on(RoomEvent.Reconnected, () => void loadChat());
    let could = true;
    room.on(RoomEvent.ParticipantPermissionsChanged, (_b, p) => { if (p !== room.localParticipant) return; const can = allowed(room, Track.Source.Microphone); if (can !== could) tell(can ? t("Vous pouvez prendre la parole.") : t("L'hôte a réservé la parole. Levez la main pour la demander.")); could = can; });
    room.on(RoomEvent.Connected, () => { could = allowed(room, Track.Source.Microphone); void loadChat(); });
    room.on(RoomEvent.Disconnected, (r) => end.current(r === DisconnectReason.PARTICIPANT_REMOVED ? "removed" : r === DisconnectReason.ROOM_DELETED || r === DisconnectReason.ROOM_CLOSED ? "ended" : r === DisconnectReason.DUPLICATE_IDENTITY ? "duplicate" : r === DisconnectReason.CLIENT_INITIATED ? "left" : "lost"));

    // Données consommées, d'après les compteurs WebRTC de chaque piste.
    const seen = new Map<string, number>(); let total = 0, counted = 0, step = "none"; const { cap } = saverPrefs();
    const meter = setInterval(async () => {
      for (const p of [room.localParticipant, ...room.remoteParticipants.values()]) for (const pub of p.trackPublications.values()) {
        const report = await (pub.track as { getRTCStatsReport?: () => Promise<RTCStatsReport | undefined> } | undefined)?.getRTCStatsReport?.().catch(() => undefined);
        report?.forEach((s: { type: string; id: string; bytesReceived?: number; bytesSent?: number }) => {
          if (s.type !== "inbound-rtp" && s.type !== "outbound-rtp") return;
          const k = `${pub.trackSid}:${s.id}`, v = s.bytesReceived ?? s.bytesSent ?? 0; total += Math.max(0, v - (seen.get(k) ?? 0)); seen.set(k, v);
        });
      }
      const mb = total / 1_000_000; setMegabytes(mb); countUsage(mb - counted); counted = mb;
      // Chaque palier n'agit qu'une fois : la personne peut ensuite rallumer la vidéo si elle le décide.
      const next = capStep(mb, cap); if (next === step) return; step = next;
      if (next === "audio" && modeRef.current !== "audio") { modes.current("audio"); tell(t`Plafond de ${cap} Mo atteint : la vidéo est arrêtée, la voix continue.`); }
      else if (next === "eco" && modeRef.current === "auto") { modes.current("eco"); tell(t`Plafond de ${cap} Mo bientôt atteint : la vidéo est réduite.`); }
    }, 5000);
    return () => { clearInterval(meter); room.removeAllListeners(); void room.disconnect(); };
  }, [room, show, tell, loadChat]);

  const guard = useCallback(async (fn: () => Promise<unknown>) => { setNotice(""); try { await fn(); } catch (e) { setNotice((e as Error).name === "NotAllowedError" ? t("Autorisation refusée par le navigateur.") : t("Action impossible sur cet appareil.")); } render(); }, []);
  const setMode = useCallback((m: Mode) => {
    modeRef.current = m; setModeState(m); applyMode(room, m);
    if (m === "audio") void guard(() => room.localParticipant.setCameraEnabled(false));
    else if (room.localParticipant.isCameraEnabled) void guard(async () => { await room.localParticipant.setCameraEnabled(false); await camOn(m); });
  }, [room, guard]);
  modes.current = setMode;
  const slow = useRef(() => {});
  /** Flou voulu mais impossible : la caméra reste coupée plutôt que de montrer la pièce sans prévenir. */
  const camOn = async (m: Mode) => {
    const pub = room.localParticipant.getTrackPublication(Track.Source.Camera);
    if (blurRef.current && !pub) {
      const wait = t("Préparation du flou…"); setNotice(wait);
      try { await room.localParticipant.setCameraEnabled(true, { ...camera(m), processor: await createBlur(() => slow.current()) }); } finally { setNotice((n) => (n === wait ? "" : n)); }
      // Le flou a pu être arrêté pendant la publication : l'image envoyée doit suivre ce que l'écran annonce.
      const track = room.localParticipant.getTrackPublication(Track.Source.Camera)?.videoTrack as LocalVideoTrack | undefined;
      if (track && !blurRef.current) await setBlur(track, false);
    }
    else { if (blurRef.current && pub?.videoTrack) await setBlur(pub.videoTrack as LocalVideoTrack, true, () => slow.current()); await room.localParticipant.setCameraEnabled(true, camera(m)); }
  };
  const toggleBlur = (on: boolean, note?: string) => guard(async () => {
    const track = room.localParticipant.getTrackPublication(Track.Source.Camera)?.videoTrack as LocalVideoTrack | undefined;
    if (track) await setBlur(track, on, () => slow.current());
    blurRef.current = on; setBlurState(on); rememberBlur(on); if (note) tell(note);
  });
  slow.current = () => void toggleBlur(false, t("Flou arrêté : cet appareil est trop lent pour le garder fluide."));
  useEffect(() => { void blurSupported().then(setCanBlur); }, []);
  const camera = (m: Mode) => (m === "eco" ? { resolution: { ...VideoPresets.h360.resolution, frameRate: 15 } } : undefined);
  const me = room.localParticipant;
  return {
    room, mode, setMode, chat, reactions, megabytes, notice, state: room.state, reconnecting: room.state === ConnectionState.Reconnecting || room.state === ConnectionState.SignalReconnecting, quality: me.connectionQuality as ConnectionQuality,
    connect: async (url: string, token: string, o: { mic: boolean; cam: boolean; mode: Mode; blur: boolean; avatar: string | null; micId?: string; camId?: string }) => {
      modeRef.current = o.mode; setModeState(o.mode);
      if (o.micId) room.options.audioCaptureDefaults = { ...room.options.audioCaptureDefaults, deviceId: o.micId };
      if (o.camId) room.options.videoCaptureDefaults = { ...room.options.videoCaptureDefaults, deviceId: o.camId };
      await room.connect(url, token); applyMode(room, o.mode); void room.startAudio().catch(() => {});
      if (o.avatar) void me.setAttributes({ avatar: o.avatar }).catch(() => {});
      if (o.mic && allowed(room, Track.Source.Microphone)) await guard(() => me.setMicrophoneEnabled(true));
      if (o.cam && o.mode !== "audio") { blurRef.current = o.blur && blurWanted(); setBlurState(blurRef.current); await guard(() => camOn(o.mode)); }
      render();
    },
    toggleMic: () => !allowed(room, Track.Source.Microphone) ? tell(t("L'hôte a réservé la parole. Levez la main pour la demander.")) : guard(() => me.setMicrophoneEnabled(!me.isMicrophoneEnabled)),
    toggleCam: () => guard(async () => { if (modeRef.current === "audio") { modeRef.current = "eco"; setModeState("eco"); applyMode(room, "eco"); } if (me.isCameraEnabled) await me.setCameraEnabled(false); else await camOn(modeRef.current); }), blur, canBlur, toggleBlur: () => toggleBlur(!blurRef.current),
    toggleScreen: () => guard(() => me.isScreenShareEnabled ? me.setScreenShareEnabled(false) : me.setScreenShareEnabled(true, screenOptions(), SCREEN_SOUND)),
    setAvatar: (code: string | null) => guard(() => me.setAttributes({ avatar: code ?? "" })),
    toggleHand: () => guard(() => me.setAttributes({ main: me.attributes.main ? "" : String(Date.now()) })),
    react: (emoji: string) => guard(async () => { if (Date.now() - reacted.current < 300) return; reacted.current = Date.now(); show(me.name || "Vous", emoji); await me.publishData(new TextEncoder().encode(emoji), { reliable: true, topic: "reaction" }); }),
    /** Enregistré d'abord, montré ensuite. Faux si l'envoi a échoué : le texte reste alors dans le champ. */
    say: async (text: string) => {
      const id = crypto.randomUUID(); setNotice("");
      try { await api(`/rooms/${code}/messages`, "POST", { id, body: text }); } catch { tell(t("Message non envoyé. Réessayez.")); return false; }
      setChat((c) => [...c, { id, name: me.name || t("Vous"), text, at: Date.now(), own: true }]);
      await me.publishData(new TextEncoder().encode(JSON.stringify({ id, text })), { reliable: true, topic: "message" }).catch(() => {}); return true;
    },
    startAudio: () => guard(() => room.startAudio()), leave: () => room.disconnect(),
  };
}

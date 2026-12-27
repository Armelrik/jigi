"use client";
import { ConnectionQuality, ConnectionState, DisconnectReason, Room, RoomEvent, Track, VideoPresets, VideoQuality, AudioPresets, type RemoteTrackPublication } from "livekit-client";
import { useCallback, useEffect, useReducer, useRef, useState } from "react";

/** auto : qualité adaptée au réseau · eco : 360p au plus · audio : aucune vidéo reçue ni envoyée. */
export type Mode = "auto" | "eco" | "audio";
export interface ChatLine { id: string; name: string; text: string; at: number; own: boolean }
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

export function useRoom(onEnd: (why: Ending) => void) {
  const [room] = useState(() => new Room({
    // Les vidéos non visibles sont suspendues et leur définition suit la taille affichée.
    adaptiveStream: true, dynacast: true, disconnectOnPageLeave: true,
    videoCaptureDefaults: { resolution: VideoPresets.h720.resolution },
    publishDefaults: { simulcast: true, videoSimulcastLayers: [VideoPresets.h180, VideoPresets.h360], audioPreset: AudioPresets.speech, dtx: true, red: true, stopMicTrackOnMute: false },
  }));
  const [, render] = useReducer((n: number) => n + 1, 0), [mode, setModeState] = useState<Mode>("auto"), [chat, setChat] = useState<ChatLine[]>([]), [megabytes, setMegabytes] = useState(0), [notice, setNotice] = useState("");
  const modeRef = useRef<Mode>("auto"), end = useRef(onEnd); end.current = onEnd;

  useEffect(() => {
    const refresh = () => render();
    const redraw = [RoomEvent.ParticipantConnected, RoomEvent.ParticipantDisconnected, RoomEvent.TrackSubscribed, RoomEvent.TrackUnsubscribed, RoomEvent.TrackMuted, RoomEvent.TrackUnmuted, RoomEvent.LocalTrackPublished, RoomEvent.LocalTrackUnpublished, RoomEvent.ActiveSpeakersChanged, RoomEvent.ConnectionStateChanged, RoomEvent.ConnectionQualityChanged, RoomEvent.ParticipantAttributesChanged, RoomEvent.AudioPlaybackStatusChanged] as const;
    redraw.forEach((e) => room.on(e, refresh));
    room.on(RoomEvent.TrackPublished, () => applyMode(room, modeRef.current));
    room.on(RoomEvent.MediaDevicesError, () => setNotice("Micro ou caméra inaccessible. Vérifiez les autorisations du navigateur."));
    room.on(RoomEvent.DataReceived, (data, p, _k, topic) => {
      if (topic !== "chat" || !p) return;
      const text = new TextDecoder().decode(data).slice(0, 2000);
      setChat((c) => [...c.slice(-199), { id: crypto.randomUUID(), name: p.name || "Invité", text, at: Date.now(), own: false }]);
    });
    room.on(RoomEvent.Disconnected, (r) => end.current(r === DisconnectReason.PARTICIPANT_REMOVED ? "removed" : r === DisconnectReason.ROOM_DELETED || r === DisconnectReason.ROOM_CLOSED ? "ended" : r === DisconnectReason.DUPLICATE_IDENTITY ? "duplicate" : r === DisconnectReason.CLIENT_INITIATED ? "left" : "lost"));

    // Données consommées, d'après les compteurs WebRTC de chaque piste.
    const seen = new Map<string, number>(); let total = 0;
    const meter = setInterval(async () => {
      for (const p of [room.localParticipant, ...room.remoteParticipants.values()]) for (const pub of p.trackPublications.values()) {
        const report = await (pub.track as { getRTCStatsReport?: () => Promise<RTCStatsReport | undefined> } | undefined)?.getRTCStatsReport?.().catch(() => undefined);
        report?.forEach((s: { type: string; id: string; bytesReceived?: number; bytesSent?: number }) => {
          if (s.type !== "inbound-rtp" && s.type !== "outbound-rtp") return;
          const k = `${pub.trackSid}:${s.id}`, v = s.bytesReceived ?? s.bytesSent ?? 0; total += Math.max(0, v - (seen.get(k) ?? 0)); seen.set(k, v);
        });
      }
      setMegabytes(total / 1_000_000);
    }, 5000);
    return () => { clearInterval(meter); room.removeAllListeners(); void room.disconnect(); };
  }, [room]);

  const guard = useCallback(async (fn: () => Promise<unknown>) => { setNotice(""); try { await fn(); } catch (e) { setNotice((e as Error).name === "NotAllowedError" ? "Autorisation refusée par le navigateur." : "Action impossible sur cet appareil."); } render(); }, []);
  const setMode = useCallback((m: Mode) => {
    modeRef.current = m; setModeState(m); applyMode(room, m);
    if (m === "audio") void guard(() => room.localParticipant.setCameraEnabled(false));
    else if (room.localParticipant.isCameraEnabled) void guard(async () => { await room.localParticipant.setCameraEnabled(false); await room.localParticipant.setCameraEnabled(true, camera(m)); });
  }, [room, guard]);
  const camera = (m: Mode) => (m === "eco" ? { resolution: { ...VideoPresets.h360.resolution, frameRate: 15 } } : undefined);
  const me = room.localParticipant;
  return {
    room, mode, setMode, chat, megabytes, notice, state: room.state, reconnecting: room.state === ConnectionState.Reconnecting || room.state === ConnectionState.SignalReconnecting, quality: me.connectionQuality as ConnectionQuality,
    connect: async (url: string, token: string, o: { mic: boolean; cam: boolean; mode: Mode; micId?: string; camId?: string }) => {
      modeRef.current = o.mode; setModeState(o.mode);
      if (o.micId) room.options.audioCaptureDefaults = { ...room.options.audioCaptureDefaults, deviceId: o.micId };
      if (o.camId) room.options.videoCaptureDefaults = { ...room.options.videoCaptureDefaults, deviceId: o.camId };
      await room.connect(url, token); applyMode(room, o.mode); void room.startAudio().catch(() => {});
      if (o.mic) await guard(() => me.setMicrophoneEnabled(true));
      if (o.cam && o.mode !== "audio") await guard(() => me.setCameraEnabled(true, camera(o.mode)));
      render();
    },
    toggleMic: () => guard(() => me.setMicrophoneEnabled(!me.isMicrophoneEnabled)),
    toggleCam: () => guard(async () => { if (modeRef.current === "audio") { modeRef.current = "eco"; setModeState("eco"); applyMode(room, "eco"); } await me.setCameraEnabled(!me.isCameraEnabled, camera(modeRef.current)); }),
    toggleScreen: () => guard(() => me.isScreenShareEnabled ? me.setScreenShareEnabled(false) : me.setScreenShareEnabled(true, screenOptions(), SCREEN_SOUND)),
    toggleHand: () => guard(() => me.setAttributes({ main: me.attributes.main ? "" : String(Date.now()) })),
    say: (text: string) => guard(async () => { await me.publishData(new TextEncoder().encode(text), { reliable: true, topic: "chat" }); setChat((c) => [...c, { id: crypto.randomUUID(), name: me.name || "Vous", text, at: Date.now(), own: true }]); }),
    startAudio: () => guard(() => room.startAudio()), leave: () => room.disconnect(),
  };
}

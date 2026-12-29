import { useEffect, useRef, useState } from "react";
import { AppState, Pressable, View } from "react-native";
import { AudioQuality, IOSOutputFormat, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus, useAudioRecorder, type RecordingOptions } from "expo-audio";
import { File } from "expo-file-system";
import { Ionicons } from "@expo/vector-icons";
import type { FileDto } from "../../src/lib/types";
import { api } from "./api";
import { BRAND, RED, T, useColors } from "./ui";
import { t } from "@/i18n";

const MAX = 300;
/** AAC mono à 24 kbit/s, comme sur le web : moins de 200 Ko par minute, lisible partout. */
const FORMAT: RecordingOptions = {
  extension: ".m4a", sampleRate: 22_050, numberOfChannels: 1, bitRate: 24_000,
  android: { outputFormat: "mpeg4", audioEncoder: "aac" }, ios: { outputFormat: IOSOutputFormat.MPEG4AAC, audioQuality: AudioQuality.MEDIUM }, web: { mimeType: "audio/webm", bitsPerSecond: 24_000 },
};
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s) % 60).padStart(2, "0")}`;

/** Enregistre dès l'affichage. Le micro est libéré à la fin, à l'annulation, ou si l'application passe en arrière-plan. */
export function VoiceRecorder({ onDone, onCancel, label = t("Envoyer le message vocal") }: { onDone: (f: File) => void; onCancel: () => void; label?: string }) {
  const c = useColors(), rec = useAudioRecorder(FORMAT), [seconds, setSeconds] = useState(0), [state, setState] = useState<"wait" | "on" | "off">("wait"), [error, setError] = useState(""), closing = useRef(false), started = useRef(false);
  const stop = async () => { if (started.current) { started.current = false; await rec.stop(); } await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }); };
  const finish = async () => {
    if (closing.current) return; closing.current = true;
    try { await stop(); if (!rec.uri) throw new Error(); onDone(new File(rec.uri)); } catch { setState("off"); setError(t("L'enregistrement a échoué. Recommencez.")); }
  };
  const last = useRef(finish); last.current = finish;
  useEffect(() => {
    let gone = false, start = 0, timer: ReturnType<typeof setInterval> | undefined;
    void (async () => {
      try {
        if (!(await requestRecordingPermissionsAsync()).granted) { if (!gone) { setState("off"); setError(t("Autorisez le micro dans les réglages du téléphone.")); } return; }
        await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true }); await rec.prepareToRecordAsync();
        if (gone) { await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }); return; }
        rec.record(); started.current = true; start = Date.now(); setState("on");
        timer = setInterval(() => { const n = (Date.now() - start) / 1000; setSeconds(n); if (n >= MAX) void last.current(); }, 250);
      } catch { if (!gone) { setState("off"); setError(t("Le micro n'est pas accessible.")); } }
    })();
    const sub = AppState.addEventListener("change", (s) => { if (s === "background" && started.current) void last.current(); });
    return () => { gone = true; clearInterval(timer); sub.remove(); if (!closing.current && started.current) { started.current = false; try { void rec.stop().catch(() => {}); } catch { /* déjà libéré */ } void setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {}); } };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const cancel = async () => { closing.current = true; await stop().catch(() => {}); onCancel(); };
  return (
    <View style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 10, minHeight: 48 }}>
      <Pressable accessibilityRole="button" accessibilityLabel={t("Annuler l'enregistrement")} hitSlop={10} onPress={() => void cancel()}><Ionicons name="trash-outline" size={24} color={c.soft} /></Pressable>
      {state === "on" && <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: RED }} />}<T style={{ flex: 1 }} size={14} accessibilityLiveRegion="polite">{error || (state === "on" ? t`Enregistrement… ${clock(seconds)}` : t("Préparation du micro…"))}</T>
      <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={state !== "on" || seconds < 1} onPress={() => void finish()} style={{ width: 48, height: 48, borderRadius: 12, backgroundColor: BRAND, opacity: state !== "on" || seconds < 1 ? 0.5 : 1, alignItems: "center", justifyContent: "center" }}><Ionicons name="checkmark" size={24} color="#fff" /></Pressable>
    </View>
  );
}

/** Rien n'est téléchargé avant l'appui sur lecture ; l'adresse signée, courte, est redemandée à chaque écoute. */
export function VoicePlayer({ file, onHeard }: { file: FileDto; onHeard?: () => void }) {
  const player = useAudioPlayer(null), st = useAudioPlayerStatus(player), [error, setError] = useState(""), [busy, setBusy] = useState(false), loaded = useRef(0), heard = useRef(onHeard); heard.current = onHeard;
  useEffect(() => { if (st.didJustFinish) heard.current?.(); }, [st.didJustFinish]);
  const toggle = async () => {
    if (st.playing) return player.pause();
    setError("");
    try {
      if (Date.now() - loaded.current > 240_000 || !st.isLoaded) { setBusy(true); const { url } = await api<{ url: string }>(`/files/${file.id}?apercu`); player.replace({ uri: url }); loaded.current = Date.now(); }
      else if (st.didJustFinish || (st.duration > 0 && st.currentTime >= st.duration - 0.1)) await player.seekTo(0);
      player.play();
    } catch (e) { setError((e as Error).message || t("Lecture impossible.")); } finally { setBusy(false); }
  };
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={st.playing ? t("Mettre en pause") : t`Écouter ${file.name}`} disabled={busy} onPress={() => void toggle()} style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 6 }}>
      <Ionicons name={st.playing ? "pause-circle" : "play-circle"} size={36} color={BRAND} /><T size={14}>{error || (busy ? t("Chargement…") : st.duration > 0 ? `${clock(st.currentTime)} / ${clock(st.duration)}` : t("Message vocal"))}</T>
    </Pressable>
  );
}

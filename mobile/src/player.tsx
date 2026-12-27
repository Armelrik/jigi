import { useEffect, useRef, useState } from "react";
import { Pressable, View, type GestureResponderEvent } from "react-native";
import { useAudioPlayer, useAudioPlayerStatus } from "expo-audio";
import { Ionicons } from "@expo/vector-icons";
import { clock } from "../../src/domain/minutes";
import { api } from "@/api";
import { BRAND, Notice, T, useColors } from "@/ui";
import { locale, t } from "@/i18n";

/** L'adresse signée du son vaut 3 heures ; elle est redemandée un peu avant. */
const FRESH = 2.75 * 3_600_000, SPEEDS = [1, 1.5, 2];

/** Lecture du son d'une réunion. Rien n'est téléchargé avant le premier appui. */
export function useRecording(id: string, durationMs: number | null) {
  const player = useAudioPlayer(null, { updateInterval: 500 }), st = useAudioPlayerStatus(player), [error, setError] = useState(""), [busy, setBusy] = useState(false), [speed, setSpeed] = useState(1), loaded = useRef(0), pending = useRef<number | null>(null);
  const total = st.duration > 0 ? st.duration : (durationMs ?? 0) / 1000;
  // Un horaire touché avant la fin du chargement est rejoint dès que le son est prêt.
  useEffect(() => { if (!player.isLoaded || !st.isLoaded || pending.current === null) return; const s = pending.current; pending.current = null; player.setPlaybackRate(speed); void player.seekTo(s).then(() => player.play()).catch(() => setError(t("Lecture impossible. Réessayez."))); }, [st, player, speed]);
  const play = async (at?: number) => {
    setError("");
    try {
      if (!loaded.current || Date.now() - loaded.current > FRESH) {
        setBusy(true); const from = at ?? st.currentTime, { url } = await api<{ url: string }>(`/recordings/${id}/media?lien`);
        pending.current = from; player.replace({ uri: url }); loaded.current = Date.now(); return;
      }
      if (!st.isLoaded) { if (at !== undefined) pending.current = at; return; }
      if (at !== undefined) await player.seekTo(at); else if (total > 0 && st.currentTime >= total - 0.3) await player.seekTo(0);
      player.play();
    } catch (e) { loaded.current = 0; setError((e as Error).message || t("Lecture impossible. Réessayez.")); } finally { setBusy(false); }
  };
  return {
    playing: st.playing, at: st.currentTime, total, error, busy: busy || (loaded.current > 0 && !st.isLoaded), speed,
    toggle: () => (st.playing ? player.pause() : void play()), go: (ms: number) => void play(ms / 1000),
    jump: (s: number) => void play(Math.min(Math.max(0, s), Math.max(0, total - 1))),
    faster: () => { const n = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length]!; setSpeed(n); if (st.isLoaded) player.setPlaybackRate(n); },
  };
}
export type Recording = ReturnType<typeof useRecording>;

export function PlayerBar({ p }: { p: Recording }) {
  const c = useColors(), [width, setWidth] = useState(1), [drag, setDrag] = useState<number | null>(null), ratio = drag ?? (p.total > 0 ? Math.min(1, p.at / p.total) : 0), at = drag === null ? p.at : drag * p.total;
  const spot = (e: GestureResponderEvent) => Math.min(1, Math.max(0, e.nativeEvent.locationX / width));
  const icon = (name: keyof typeof Ionicons.glyphMap, size: number, label: string, fn: () => void) => <Pressable accessibilityRole="button" accessibilityLabel={label} hitSlop={8} onPress={fn}><Ionicons name={name} size={size} color={size > 40 ? BRAND : c.ink} /></Pressable>;
  return (
    <View style={{ gap: 8 }}>
      <View accessible accessibilityRole="adjustable" accessibilityLabel={t("Position de lecture")} accessibilityValue={{ text: `${clock(p.at * 1000)} / ${clock(p.total * 1000)}` }} accessibilityActions={[{ name: "increment" }, { name: "decrement" }]} onAccessibilityAction={(e) => p.jump(p.at + (e.nativeEvent.actionName === "increment" ? 15 : -15))}
        onLayout={(e) => setWidth(e.nativeEvent.layout.width || 1)} onStartShouldSetResponder={() => true} onResponderGrant={(e) => setDrag(spot(e))} onResponderMove={(e) => setDrag(spot(e))} onResponderRelease={(e) => { setDrag(null); p.jump(spot(e) * p.total); }} onResponderTerminate={() => setDrag(null)} style={{ height: 32, justifyContent: "center" }}><View pointerEvents="none" style={{ height: 6, borderRadius: 3, backgroundColor: c.tint, overflow: "hidden" }}><View style={{ height: 6, width: `${ratio * 100}%`, backgroundColor: BRAND }} /></View></View>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <T soft size={13} style={{ minWidth: 96 }}>{p.busy ? t("Chargement…") : `${clock(at * 1000)} / ${clock(p.total * 1000)}`}</T>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 18 }}>{icon("play-back", 24, t("Reculer de 15 secondes"), () => p.jump(p.at - 15))}{icon(p.playing ? "pause-circle" : "play-circle", 52, p.playing ? t("Mettre en pause") : t("Écouter"), p.toggle)}{icon("play-forward", 24, t("Avancer de 15 secondes"), () => p.jump(p.at + 15))}</View>
        <Pressable accessibilityRole="button" accessibilityLabel={t`Vitesse de lecture : ${p.speed}`} hitSlop={8} onPress={p.faster} style={{ minWidth: 48, alignItems: "center", paddingVertical: 6, borderRadius: 8, backgroundColor: c.tint }}><T size={14} bold style={{ color: c.link }}>×{p.speed.toLocaleString(locale())}</T></Pressable>
      </View>
      {!!p.error && <Notice>{p.error}</Notice>}
    </View>
  );
}

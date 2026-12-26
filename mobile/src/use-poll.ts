import { useCallback, useEffect, useState } from "react";
import { AppState } from "react-native";
import { useFocusEffect } from "expo-router";
import { api } from "./api";

/** Lecture rafraîchie tant que l'écran est visible et l'application au premier plan (rien en arrière-plan). */
export function usePoll<T>(path: string, ms: number) {
  const [data, setData] = useState<T>(), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const load = useCallback(async () => { try { setData(await api<T>(path)); setError(""); } catch (e) { setError((e as Error).message); } }, [path]);
  useFocusEffect(useCallback(() => { void load(); const timer = setInterval(() => { if (AppState.currentState === "active") void load(); }, ms); return () => clearInterval(timer); }, [load, ms]));
  useEffect(() => { const s = AppState.addEventListener("change", (x) => { if (x === "active") void load(); }); return () => s.remove(); }, [load]);
  return { data, error, busy, load, refresh: async () => { setBusy(true); await load(); setBusy(false); } };
}

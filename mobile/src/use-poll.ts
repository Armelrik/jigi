import { useCallback, useEffect, useState } from "react";
import { AppState } from "react-native";
import { useFocusEffect } from "expo-router";
import { api } from "./api";
import { offlineText } from "./i18n";
import { epoch, keep, kept, recall } from "./offline";

/** Lecture rafraîchie tant que l'écran est visible et l'application au premier plan (rien en arrière-plan). Sans réseau, la dernière réponse enregistrée. `always` : pour la barre d'onglets, qui n'est pas un écran et ne reçoit pas l'événement de visibilité. */
export function usePoll<T>(path: string, ms: number, always = false) {
  const [data, setData] = useState<T | undefined>(() => (kept(path) ? recall<T>(path) ?? undefined : undefined)), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    const since = epoch();
    try { const d = await api<T>(path); setData(d); setError(""); if (kept(path)) keep(path, d, since); }
    catch (e) { setError((e as { status?: number }).status === 0 && kept(path) && recall(path) !== null ? offlineText() : (e as Error).message); }
  }, [path]);
  const run = useCallback(() => { void load(); const timer = setInterval(() => { if (AppState.currentState === "active") void load(); }, ms); return () => clearInterval(timer); }, [load, ms]);
  useFocusEffect(useCallback(() => (always ? undefined : run()), [always, run]));
  useEffect(() => (always ? run() : undefined), [always, run]);
  useEffect(() => { const s = AppState.addEventListener("change", (x) => { if (x === "active") void load(); }); return () => s.remove(); }, [load]);
  return { data, error, busy, load, refresh: async () => { setBusy(true); await load(); setBusy(false); } };
}

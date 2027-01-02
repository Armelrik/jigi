import { createContext, useCallback, useContext, useEffect, useState } from "react";
import type { MeDto } from "../../src/lib/types";
import { AppState } from "react-native";
import { api, restoreToken, setExpiredHandler, storeToken } from "./api";
import { setLang, t } from "./i18n";
import { epoch, forgetAll, keepMe, recallMe } from "./offline";
import { clearOutbox } from "./outbox";

interface Session { me: MeDto | null; ready: boolean; offline: boolean; login: (email: string, password: string, code?: string) => Promise<void>; /** Entre avec un jeton rapporté de Kudi, société déjà choisie. */ enter: (token: string) => Promise<void>; /** Change de société ; ce qui est gardé sur le téléphone pour l'ancienne est effacé. */ switchTo: (id: string) => Promise<void>; /** Plusieurs sociétés après un mot de passe : à choisir avant d'entrer. */ choosing: boolean; logout: () => Promise<void>; reload: () => Promise<void> }
const Ctx = createContext<Session | null>(null);
export const useSession = () => useContext(Ctx)!;

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [me, setMe] = useState<MeDto | null>(null), [ready, setReady] = useState(false), [offline, setOffline] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const reload = useCallback(async () => { try { const m = await api<MeDto>("/me"), known = recallMe(); if (known && known.membershipId !== m.membershipId) { forgetAll(); clearOutbox(); } keepMe(m, epoch()); setLang(m.user.locale); setMe(m); setOffline(false); return m; } catch (e) { if ((e as { status?: number }).status !== 401) setOffline(true); return null; } }, []);
  const forget = useCallback(async () => { await storeToken(null); clearOutbox(); forgetAll(); setMe(null); setOffline(false); setChoosing(false); }, []);
  useEffect(() => { setExpiredHandler(() => void forget()); void (async () => { if (await restoreToken().catch(() => false)) {
    // Le profil enregistré ouvre l'application tout de suite, même sans réseau ; le serveur confirme ensuite.
    const saved = recallMe(); if (saved) { setLang(saved.user.locale); setMe(saved); setReady(true); }
    await reload();
  } setReady(true); })(); }, [reload, forget]);
  useEffect(() => { if (!offline) return; const tick = () => { if (AppState.currentState === "active") void reload(); }, timer = setInterval(tick, 20_000), s = AppState.addEventListener("change", tick); return () => { clearInterval(timer); s.remove(); }; }, [offline, reload]);
  // L'ancienne session est fermée côté serveur avant d'être remplacée.
  const enter = useCallback(async (token: string) => { if (await restoreToken().catch(() => false)) await api("/auth/logout", "POST").catch(() => {}); await forget(); await storeToken(token); await reload(); }, [forget, reload]);
  return <Ctx.Provider value={{
    me, ready, offline, choosing, reload: async () => { await reload(); },
    enter,
    switchTo: async (id) => { if (id !== me?.org.id) { await api("/me/organization", "POST", { id }); if (!(await reload())) throw new Error(t("Pas de connexion. Vérifiez votre réseau.")); } setChoosing(false); },
    login: async (email, password, code) => { const { token } = await api<{ token: string }>("/auth/login", "POST", { login: email, password, client: "mobile", code: code || undefined }); await storeToken(token); setChoosing(true); const m = await reload(); setChoosing((m?.orgs.length ?? 0) > 1); },
    logout: async () => { await api("/auth/logout", "POST").catch(() => {}); await forget(); },
  }}>{children}</Ctx.Provider>;
}

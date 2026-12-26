import { createContext, useCallback, useContext, useEffect, useState } from "react";
import type { MeDto } from "../../src/lib/types";
import { api, restoreToken, setExpiredHandler, storeToken } from "./api";
import { setLang } from "./i18n";
import { clearOutbox } from "./outbox";

interface Session { me: MeDto | null; ready: boolean; offline: boolean; login: (email: string, password: string, code?: string) => Promise<void>; logout: () => Promise<void>; reload: () => Promise<void> }
const Ctx = createContext<Session | null>(null);
export const useSession = () => useContext(Ctx)!;

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [me, setMe] = useState<MeDto | null>(null), [ready, setReady] = useState(false), [offline, setOffline] = useState(false);
  const reload = useCallback(async () => { try { const m = await api<MeDto>("/me"); setLang(m.user.locale); setMe(m); setOffline(false); } catch (e) { if ((e as { status?: number }).status !== 401) setOffline(true); } }, []);
  const forget = useCallback(async () => { await storeToken(null); clearOutbox(); setMe(null); setOffline(false); }, []);
  useEffect(() => { setExpiredHandler(() => void forget()); void (async () => { if (await restoreToken().catch(() => false)) await reload(); setReady(true); })(); }, [reload, forget]);
  return <Ctx.Provider value={{
    me, ready, offline, reload,
    login: async (email, password, code) => { const { token } = await api<{ token: string }>("/auth/login", "POST", { email: email.trim(), password, client: "mobile", code: code || undefined }); await storeToken(token); await reload(); },
    logout: async () => { await api("/auth/logout", "POST").catch(() => {}); await forget(); },
  }}>{children}</Ctx.Provider>;
}

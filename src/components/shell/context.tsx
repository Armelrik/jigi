"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import useSWR, { SWRConfig, useSWRConfig } from "swr";
import { api, get } from "@/lib/api";
import { Photos } from "@/components/ui";
import { syncPush } from "@/lib/push";
import type { ConversationDto, DailyDto, MeDto, MeetingDto, Person, TeamDto } from "@/lib/types";

interface Ctx { me: MeDto; live: boolean; onEvent: (fn: (id: string) => void) => () => void; refreshMe: () => void; /** Affiché dans Kudi : la navigation reste dans le volet, les réunions s'ouvrent à côté. */ volet: boolean }
const C = createContext<Ctx | null>(null);
export const useApp = () => useContext(C)!;
/** Adresse des discussions, selon qu'on est dans Jigi ou dans le volet de Kudi. */
export const useChatPath = () => { const { volet } = useApp(); return { list: volet ? "/volet" : "/messages", one: (id: string) => `${volet ? "/volet" : ""}/messages/${id}` }; };

const listeners = new Set<(id: string) => void>();

/**
 * Flux temps réel par EventSource (Ably, sans SDK à télécharger) s'il est configuré ; sinon `live` reste faux et les
 * écrans interrogent plus souvent. Le jeton dure 15 minutes : on se reconnecte avec un nouveau avant l'échéance.
 */
function useRealtime(onChange: () => void) {
  const [live, setLive] = useState(false);
  useEffect(() => {
    let source: EventSource | null = null, timer: ReturnType<typeof setTimeout> | undefined, stopped = false;
    const later = (ms: number) => { clearTimeout(timer); timer = setTimeout(() => void open(), ms); };
    const open = async () => {
      const r = await api<{ token: { token: string } | null; channel: string }>("/realtime/token", "POST").catch(() => undefined);
      if (stopped) return;
      if (!r) return later(30_000);
      if (!r.token) return; // temps réel non configuré
      const old = source, next = new EventSource(`https://realtime.ably.io/event-stream?v=1.2&channels=${encodeURIComponent(r.channel)}&accessToken=${encodeURIComponent(r.token.token)}`);
      source = next;
      next.onopen = () => { old?.close(); setLive(true); onChange(); };
      next.onmessage = (m) => {
        try { const e = JSON.parse((JSON.parse(m.data as string) as { data: string }).data) as { entity_id: string }; listeners.forEach((l) => l(e.entity_id)); onChange(); } catch { /* enveloppe inconnue */ }
      };
      next.onerror = () => { next.close(); old?.close(); setLive(false); if (source === next) later(5_000); };
      later(13 * 60_000);
    };
    void open();
    return () => { stopped = true; clearTimeout(timer); source?.close(); };
  }, [onChange]);
  return live;
}

function Inner({ me: initial, volet = false, children }: { me: MeDto; volet?: boolean; children: React.ReactNode }) {
  const { mutate } = useSWRConfig();
  const { data: me = initial, mutate: refreshMe } = useSWR<MeDto>("/me", get, { fallbackData: initial, revalidateOnMount: true, refreshInterval: 60_000 });
  // Un autre onglet, ou le volet de Kudi, a changé d'espace : cette page montrerait le mauvais.
  useEffect(() => { if (me.membershipId !== initial.membershipId) location.assign(volet ? "/volet" : "/"); }, [me.membershipId, initial.membershipId, volet]);
  const onChange = useCallback(() => { void mutate("/conversations"); void mutate("/meetings"); }, [mutate]);
  const live = useRealtime(onChange);
  const onEvent = useCallback((fn: (id: string) => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; }, []);
  useEffect(() => { if (!volet && "serviceWorker" in navigator && process.env.NODE_ENV === "production") void navigator.serviceWorker.register("/sw.js").then(() => syncPush(initial.user.id)).catch(() => {}); }, [initial.user.id, volet]);
  const value = useMemo(() => ({ me, live, onEvent, volet, refreshMe: () => void refreshMe() }), [me, live, onEvent, volet, refreshMe]);
  const { data: people } = usePeople(), photos = useMemo(() => new Map((people ?? []).flatMap((p) => (p.photo ? [[p.id, p.photo] as const] : []))), [people]);
  return <C.Provider value={value}><Photos.Provider value={photos}>{children}</Photos.Provider></C.Provider>;
}
export function AppProvider(p: { me: MeDto; volet?: boolean; children: React.ReactNode }) {
  // Cache neuf à chaque organisation : aucune donnée d'un espace ne subsiste dans un autre.
  return <SWRConfig key={p.me.membershipId} value={{ provider: () => new Map(), revalidateOnFocus: true }}><Inner {...p} /></SWRConfig>;
}
export const useConversations = () => { const { live } = useApp(); return useSWR<ConversationDto[]>("/conversations", get, { refreshInterval: live ? 30_000 : 5_000 }); };
export const useMeetings = () => { const { live } = useApp(); return useSWR<MeetingDto[]>("/meetings", get, { refreshInterval: live ? 30_000 : 8_000 }); };
export const useDailies = () => useSWR<DailyDto[]>("/daily", get, { refreshInterval: 60_000 });
export const useTeams = () => useSWR<TeamDto[]>("/teams", get, { refreshInterval: 60_000 });
export const usePeople = () => useSWR<Person[]>("/members", get, { refreshInterval: 45_000 });

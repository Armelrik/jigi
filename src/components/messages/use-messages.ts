"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, RequestError, message as text } from "@/lib/api";
import type { FileDto, MessageDto, MessagePage } from "@/lib/types";
import { useApp } from "@/components/shell/context";

export interface Draft { clientId: string; body: string; replyToId?: string; files?: FileDto[]; announce?: boolean; at: string; error?: string }
const load = (k: string): Draft[] => { try { return JSON.parse(localStorage.getItem(k) ?? "[]") as Draft[]; } catch { return []; } };
const save = (k: string, d: Draft[]) => { try { if (d.length) localStorage.setItem(k, JSON.stringify(d.slice(-50))); else localStorage.removeItem(k); } catch { /* stockage refusé */ } };

/**
 * Fil d'une conversation. Lecture par curseur de révision ; envois placés dans une file locale persistante et rejoués
 * avec le même identifiant, donc sans doublon après une coupure.
 */
export function useMessages(id: string) {
  const { me, live, onEvent } = useApp();
  const key = `jigi-outbox:${me.membershipId}:${id}`;
  const [items, setItems] = useState<Map<string, MessageDto>>(new Map()), [hasMore, setHasMore] = useState(false), [ready, setReady] = useState(false), [error, setError] = useState(""), [drafts, setDrafts] = useState<Draft[]>([]);
  const rev = useRef<number | null>(null), pulling = useRef<Promise<void> | null>(null), sending = useRef(false), queue = useRef<Draft[]>([]);
  const merge = (list: MessageDto[]) => list.length && setItems((m) => { const n = new Map(m); for (const x of list) { const old = n.get(x.id); if (!old || old.rev <= x.rev) n.set(x.id, x); } return n; });

  const pull = useCallback(() => (pulling.current ??= (async () => {
    try {
      for (let more = true; more;) {
        const first = rev.current === null;
        const p = await api<MessagePage>(`/conversations/${id}/messages${first ? "" : `?after=${rev.current}`}`);
        merge(p.messages); rev.current = p.rev;
        if (first) { setHasMore(p.hasMore); more = false; } else more = p.hasMore;
      }
      setError(""); setReady(true);
    } catch (e) { setError(text(e)); if (e instanceof RequestError && e.status !== 0) setReady(true); }
    finally { pulling.current = null; }
  })()), [id]);

  const put = useCallback((d: Draft[]) => { queue.current = d; save(key, d); setDrafts(d); }, [key]);
  const flush = useCallback(async () => {
    if (sending.current) return;
    sending.current = true;
    try {
      for (let d = queue.current.find((x) => !x.error); d; d = queue.current.find((x) => !x.error)) {
        const cur = d;
        try {
          const m = await api<MessageDto>(`/conversations/${id}/messages`, "POST", { clientId: cur.clientId, body: cur.body, replyToId: cur.replyToId, fileIds: cur.files?.map((f) => f.id), announce: cur.announce });
          merge([m]); put(queue.current.filter((x) => x.clientId !== cur.clientId));
        } catch (e) {
          // Réseau, serveur ou débit : on garde et on réessaie. Refus : on l'affiche.
          if (e instanceof RequestError && (e.status === 0 || e.status >= 500 || e.status === 429)) break;
          put(queue.current.map((x) => (x.clientId === cur.clientId ? { ...x, error: text(e) } : x)));
        }
      }
    } finally { sending.current = false; }
  }, [id, put]);

  useEffect(() => {
    queue.current = load(key); setDrafts(queue.current); void pull(); void flush();
    const tick = () => { if (document.visibilityState === "visible") { void pull(); void flush(); } };
    const t = setInterval(tick, live ? 20_000 : 3_000), off = onEvent((e) => { if (e === id) void pull(); });
    addEventListener("online", tick); document.addEventListener("visibilitychange", tick);
    return () => { clearInterval(t); off(); removeEventListener("online", tick); document.removeEventListener("visibilitychange", tick); };
  }, [id, key, live, onEvent, pull, flush]);

  const messages = [...items.values()].sort((a, b) => a.seq - b.seq);
  const known = new Set(messages.map((m) => m.clientId));
  return {
    messages, hasMore, ready, error, drafts: drafts.filter((d) => !known.has(d.clientId)), pull,
    older: async () => { const p = await api<MessagePage>(`/conversations/${id}/messages?before=${messages[0]!.seq}`); merge(p.messages); setHasMore(p.hasMore); },
    send: (body: string, replyToId?: string, files?: FileDto[], announce?: boolean) => { put([...queue.current, { clientId: crypto.randomUUID(), body, replyToId, files, announce, at: new Date().toISOString() }]); void flush(); },
    retry: (c: string) => { put(queue.current.map((x) => (x.clientId === c ? { ...x, error: undefined } : x))); void flush(); },
    discard: (c: string) => put(queue.current.filter((x) => x.clientId !== c)),
  };
}

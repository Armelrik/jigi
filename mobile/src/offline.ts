import type { ConversationDto, MeDto, MessageDto, MessagePage } from "../../src/lib/types";
import { api } from "./api";
import { names, readFile, removeFile, wipeFiles, writeFile } from "./disk";

/**
 * Lecture hors connexion : les dernières réponses du serveur restent sur le téléphone et s'affichent sans réseau.
 * Tout est effacé à la déconnexion, quand l'accès est retiré, ou après 30 jours sans avoir pu joindre le serveur.
 */
const DAYS = 30, PAGE = 60, RECENT = 10, EVERY = 2 * 60_000;
let era = 0, last = 0;
/** Une réponse demandée avant l'effacement ne doit pas être enregistrée après. */
export const epoch = () => era;
export function forgetAll() { era++; last = 0; wipeFiles(); }

const file = (key: string) => `${key.replace(/[^\w-]/g, "_")}.json`;
export function recall<T>(key: string): T | null { try { return JSON.parse(readFile(file(key)) ?? "null") as T | null; } catch { return null; } }
export function keep(key: string, value: unknown, since: number) { if (since === era) writeFile(file(key), JSON.stringify(value)); }
/** Les listes utiles sans réseau ; le reste (calendrier par mois, comptes rendus) se lit en ligne. */
export const kept = (path: string) => /^\/(conversations|members|meetings|meetings\?scope=past|actions|daily|teams|announcements|sites|reports|conversations\/[\w-]+\/pins)$/.test(path);

export const keepMe = (me: MeDto, since: number) => keep("moi", { me, at: Date.now() }, since);
export function recallMe(): MeDto | null {
  const s = recall<{ me: MeDto; at: number }>("moi"); if (!s) return null;
  if (Date.now() - s.at > DAYS * 864e5) { forgetAll(); return null; }
  return s.me;
}

interface Thread { messages: MessageDto[]; more: boolean; mark?: string }
const thread = (id: string) => `fil-${id}`;
export const recallThread = (id: string) => recall<Thread>(thread(id));
export function keepThread(id: string, all: MessageDto[], more: boolean, since: number, mark?: string) {
  const messages = [...all].sort((a, b) => b.seq - a.seq).slice(0, PAGE);
  keep(thread(id), { messages, more: more || all.length > PAGE, mark } satisfies Thread, since);
}
export const dropThread = (id: string) => removeFile(file(thread(id)));

/** Met de côté les dix conversations les plus récentes, même jamais ouvertes ici, et oublie celles qu'on a quittées. Ne marque rien comme lu. */
export async function keepRecent(list: ConversationDto[]) {
  if (Date.now() - last < EVERY) return; last = Date.now();
  const mine = list.filter((c) => c.joined), files = new Set(mine.map((c) => file(thread(c.id)))), since = era;
  for (const n of names()) if (n.startsWith("fil-") && !files.has(n)) removeFile(n);
  for (const c of [...mine].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, RECENT)) {
    if (recallThread(c.id)?.mark === c.updatedAt) continue;
    try { const p = await api<MessagePage>(`/conversations/${c.id}/messages`); keepThread(c.id, p.messages, p.hasMore, since, c.updatedAt); } catch { return; }
  }
}

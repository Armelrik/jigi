import { useEffect, useSyncExternalStore } from "react";
import { AppState } from "react-native";
import { randomUUID } from "expo-crypto";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import * as Location from "expo-location";
import { fit } from "../../src/domain/data-saver";
import type { Position } from "../../src/domain/report";
import type { FileDto, SiteDto } from "../../src/lib/types";
import { api, RequestError } from "./api";
import { readFile, removeFile, sendStash, stash, writeFile } from "./disk";
import { epoch } from "./offline";
import { t } from "./i18n";

/** Pièce d'un rapport, gardée sur le téléphone. `sent` : déjà arrivée au stockage. */
export interface Piece { name: string; label: string; size: number; mime: string; sent?: string }
export interface FieldDraft { clientId: string; siteId: string; body: string; problem: boolean; files: Piece[] }
export interface Pending extends FieldDraft { conversationId: string; site: string; at: string; position: Position | null; error?: string }

/**
 * Rapports de terrain : écrits d'abord sur le téléphone, envoyés ensuite. Sans réseau ils attendent, et partent
 * quand l'application est ouverte. Tout est effacé avec les lectures hors connexion, à la déconnexion.
 */
const QUEUE = "rapports.json", DRAFT = "rapport-brouillon.json", PREFS = "rapport-position.json", NONE: Pending[] = [];
const read = <T,>(name: string): T | null => { try { return JSON.parse(readFile(name) ?? "null") as T | null; } catch { return null; } };
let cache: Pending[] = NONE, era = -1, running = false; const listeners = new Set<() => void>();
export function pending(): Pending[] { if (era !== epoch()) { era = epoch(); cache = read<Pending[]>(QUEUE) ?? NONE; } return cache; }
function save(list: Pending[]) { cache = list; era = epoch(); writeFile(QUEUE, JSON.stringify(list)); listeners.forEach((f) => f()); }
const subscribe = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };
export const usePending = () => useSyncExternalStore(subscribe, pending, pending);

const blank = (): FieldDraft => ({ clientId: randomUUID(), siteId: "", body: "", problem: false, files: [] });
/** Le brouillon survit si Android ferme l'application pendant que l'appareil photo est ouvert. */
export const draft = () => read<FieldDraft>(DRAFT) ?? blank();
export const saveDraft = (d: FieldDraft) => writeFile(DRAFT, JSON.stringify(d));
export const clearDraft = (d: FieldDraft) => { d.files.forEach((f) => removeFile(f.name)); removeFile(DRAFT); return blank(); };
export const wantsPosition = () => read<boolean>(PREFS) === true;
export const setWantsPosition = (on: boolean) => writeFile(PREFS, JSON.stringify(on));

/** Photo réduite et recomposée : le lieu caché dans l'image par l'appareil disparaît. */
export async function photo(uri: string, w: number, h: number): Promise<Piece> {
  const ctx = ImageManipulator.manipulate(uri), max = fit(w || 1600, h || 1600, 1600); if (w > 1600 || h > 1600) ctx.resize(w >= h ? { width: max.w } : { height: max.h });
  const out = await (await ctx.renderAsync()).saveAsync({ compress: 0.7, format: SaveFormat.JPEG }), id = randomUUID(), name = `rapport-${id}.jpg`;
  return { name, label: `Photo ${new Date().toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" }).replace(/[/:]/g, "-")}.jpg`, size: await stash(out.uri, name), mime: "image/jpeg" };
}
export async function sound(uri: string): Promise<Piece> { const name = `rapport-${randomUUID()}.m4a`; return { name, label: t("Message vocal.m4a"), size: await stash(uri, name), mime: "audio/mp4" }; }

/** Une seule mesure, demandée par l'envoi. Aucun suivi, rien en arrière-plan. */
export async function locate(): Promise<Position> {
  if (!(await Location.requestForegroundPermissionsAsync()).granted) throw new Error(t("Autorisez la position dans les réglages du téléphone, ou envoyez sans elle."));
  const slow = new Promise<null>((ok) => setTimeout(() => ok(null), 20_000)), fix = Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }).catch(() => null);
  const p = (await Promise.race([fix, slow])) ?? (await Location.getLastKnownPositionAsync({ maxAge: 120_000 }).catch(() => null));
  if (!p) throw new Error(t("Position introuvable. Activez la localisation, sortez à découvert, ou envoyez sans elle."));
  return { latitude: p.coords.latitude, longitude: p.coords.longitude, accuracy: p.coords.accuracy };
}

export function enqueue(d: FieldDraft, site: SiteDto, at: string, position: Position | null) {
  save([...pending(), { ...d, body: d.body.trim(), conversationId: site.conversationId, site: site.name, at, position }]);
  if (!read<Pending[]>(QUEUE)?.some((x) => x.clientId === d.clientId)) { save(pending().filter((x) => x.clientId !== d.clientId)); throw new Error(t("Le téléphone n'a plus assez de place pour garder ce rapport.")); }
  removeFile(DRAFT); void flush();
}
const change = (id: string, p: Partial<Pending>) => save(pending().map((x) => (x.clientId === id ? { ...x, ...p } : x)));
export function dropPending(p: Pending) { p.files.forEach((f) => removeFile(f.name)); save(pending().filter((x) => x.clientId !== p.clientId)); }
export function retryPending(p: Pending) { change(p.clientId, { error: undefined, files: p.files.map((f) => ({ ...f, sent: undefined })) }); void flush(); }

/** Envoie les rapports en attente, un à la fois. Le même identifiant évite tout doublon si la réponse se perd. */
export async function flush() {
  if (running) return; running = true; const since = epoch(), same = () => epoch() === since, tried = new Set<string>();
  try {
    for (let p = pending().find((x) => !x.error); p; p = pending().find((x) => !x.error)) {
      const id = p.clientId;
      try {
        for (const f of p.files) {
          if (f.sent) continue;
          const r = await api<{ file: FileDto; url: string }>(`/conversations/${p.conversationId}/files`, "POST", { name: f.label, size: f.size, mime: f.mime }); if (!same()) return;
          const status = await sendStash(f.name, r.url).catch(() => 0); if (!same()) return;
          if (status < 200 || status >= 300) throw new RequestError(0, "");
          await api(`/files/${r.file.id}`, "POST"); if (!same()) return;
          change(id, { files: pending().find((x) => x.clientId === id)!.files.map((x) => (x.name === f.name ? { ...x, sent: r.file.id } : x)) });
        }
        const now = pending().find((x) => x.clientId === id)!;
        await api(`/sites/${p.siteId}/reports`, "POST", { clientId: id, body: p.body, problem: p.problem, takenAt: p.at, position: p.position, fileIds: now.files.map((f) => f.sent) }); if (!same()) return;
        dropPending(now);
      } catch (e) {
        if (!same()) return; const x = e instanceof RequestError ? e : null;
        // Envois restés plus de deux jours sans leur rapport : le serveur les a effacés, on les renvoie une fois.
        if (x?.code === "file_gone" && !tried.has(id)) { tried.add(id); change(id, { files: p.files.map((f) => ({ ...f, sent: undefined })) }); continue; }
        if (!x || x.status === 0 || x.status === 401 || x.status === 429 || x.status >= 500) return;
        change(id, { error: x.message });
      }
    }
  } finally { running = false; }
}
/** Reprend les envois tant que l'application est au premier plan. */
export function useFieldSync() {
  useEffect(() => { const go = () => { if (AppState.currentState === "active" && pending().some((x) => !x.error)) void flush(); }; go(); const timer = setInterval(go, 20_000), s = AppState.addEventListener("change", go); return () => { clearInterval(timer); s.remove(); }; }, []);
}

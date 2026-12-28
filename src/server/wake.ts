import "server-only";
import { appUrl } from "./env";
import { listKeys, putMark, removeObject, storageConfig } from "./storage";

/**
 * Réveils : un repère vide par minute et par espace, posé dans le stockage. La tâche planifiée les lit chaque minute sans
 * toucher à la base, qui peut donc rester en veille tant qu'aucun envoi n'est dû.
 */
const MIN = 60_000, DAY = 86_400_000;
/** Un dossier par site : deux déploiements peuvent partager un même stockage. */
const folder = () => `reveil/${new URL(appUrl()).hostname}/`;
const stamp = (ms: number) => new Date(ms).toISOString().slice(0, 16).replace(/\D/g, "");
export const wakeKey = (at: Date, tenantId: string) => `${folder()}${stamp(Math.ceil(at.getTime() / MIN) * MIN)}/${tenantId}`;
export async function wakeAt(at: Date, tenantId: string) {
  if (storageConfig()) await putMark(wakeKey(at, tenantId));
}

/** Traite les espaces dont l'heure est venue. En cas d'échec le repère reste, et la minute suivante réessaie, pendant un jour. */
export async function runDue(job: (tenantId: string) => Promise<void>, now = Date.now()) {
  if (!storageConfig()) return { done: 0, failed: 0 };
  const dir = folder(), split = (key: string) => key.slice(dir.length).split("/"), due = new Map<string, string[]>(), limit = stamp(now - 1000), old = stamp(now - DAY);
  for (const key of await listKeys(dir)) { const [minute = "", tenant = ""] = split(key); if (minute <= limit) due.set(tenant, [...(due.get(tenant) ?? []), key]); }
  let done = 0, failed = 0;
  for (const [tenant, keys] of due) {
    try { await job(tenant); done++; await Promise.all(keys.map(removeObject)); }
    catch (e) { failed++; console.error(JSON.stringify({ at: "wake", error: (e as Error).name })); await Promise.all(keys.filter((k) => split(k)[0]! < old).map((k) => removeObject(k).catch(() => {}))); }
  }
  return { done, failed };
}

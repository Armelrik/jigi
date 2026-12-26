import "server-only";
import { randomUUID } from "node:crypto";
import { after } from "next/server";

/**
 * Diffusion temps réel. PostgreSQL reste la source de vérité : l'enveloppe ne porte aucun contenu, elle dit
 * seulement « il y a du nouveau », et le client relit par curseur avec ses droits. Une publication perdue est
 * donc rattrapée à la lecture suivante. Sans clé Ably, les clients interrogent le serveur.
 */
export type RealtimeType = "message.changed" | "conversation.changed" | "meeting.state_changed";
// Un seul canal par membre, alimenté par le serveur : quitter une conversation coupe la diffusion aussitôt,
// sans attendre l'expiration du jeton.
export const memberChannel = (tenantId: string, membershipId: string) => `tenant:${tenantId}:member:${membershipId}`;
const key = () => process.env.ABLY_API_KEY || null;
const auth = (k: string) => ({ authorization: `Basic ${Buffer.from(k).toString("base64")}`, "content-type": "application/json" });

export function publish(channels: string[], e: { tenantId: string; type: RealtimeType; entityId: string; version?: number }) {
  const k = key();
  if (!k || !channels.length) return;
  const data = JSON.stringify({ event_id: randomUUID(), tenant_id: e.tenantId, type: e.type, entity_id: e.entityId, version: e.version ?? 0, occurred_at: new Date().toISOString() });
  after(async () => {
    try {
      const r = await fetch("https://rest.ably.io/messages", { method: "POST", headers: auth(k), signal: AbortSignal.timeout(5000), body: JSON.stringify({ channels, messages: { name: e.type, data } }) });
      if (!r.ok) console.error(JSON.stringify({ at: "realtime", status: r.status }));
    } catch { console.error(JSON.stringify({ at: "realtime", status: "unreachable" })); }
  });
}

/** Jeton court, en lecture seule, limité aux canaux calculés par le serveur. */
export async function realtimeToken(clientId: string, channels: string[]): Promise<unknown | null> {
  const k = key();
  if (!k) return null;
  const capability = JSON.stringify(Object.fromEntries(channels.map((c) => [c, ["subscribe"]])));
  const r = await fetch(`https://rest.ably.io/keys/${encodeURIComponent(k.split(":")[0]!)}/requestToken`, {
    method: "POST", headers: auth(k), signal: AbortSignal.timeout(5000),
    body: JSON.stringify({ ttl: 15 * 60_000, capability, clientId, timestamp: Date.now(), nonce: randomUUID() }),
  });
  if (!r.ok) throw new Error("Jeton temps réel refusé.");
  return r.json();
}

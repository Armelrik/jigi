import "server-only";
import { AccessToken, RoomServiceClient, TrackSource, WebhookReceiver } from "livekit-server-sdk";

/** Fournisseur média. Seul ce fichier connaît LiveKit : passer du cloud à un serveur propre ne change que ces variables. */
function config() {
  const { LIVEKIT_URL: url, LIVEKIT_API_KEY: key, LIVEKIT_API_SECRET: secret } = process.env;
  return url && key && secret ? { url, key, secret } : null;
}
export const mediaEnabled = () => config() !== null;
const rooms = (c: NonNullable<ReturnType<typeof config>>) => new RoomServiceClient(c.url.replace(/^ws/, "http"), c.key, c.secret);

export async function openRoom(room: string, maxParticipants: number) {
  const c = config()!;
  await rooms(c).createRoom({ name: room, maxParticipants, emptyTimeout: 300, departureTimeout: 60 });
}

/** Jeton de 10 minutes, valable pour une seule salle. Il ne donne aucun droit d'administration, même à l'hôte. */
export async function joinToken(p: { room: string; identity: string; name: string; role: string; audioOnly: boolean }) {
  const c = config()!;
  const t = new AccessToken(c.key, c.secret, { identity: p.identity, name: p.name, ttl: "10m", metadata: JSON.stringify({ role: p.role }) });
  t.addGrant({
    room: p.room, roomJoin: true, canSubscribe: true, canPublish: true, canPublishData: true, canUpdateOwnMetadata: true,
    canPublishSources: [TrackSource.MICROPHONE, ...(p.audioOnly ? [] : [TrackSource.CAMERA]), ...(p.role === "GUEST" ? [] : [TrackSource.SCREEN_SHARE, TrackSource.SCREEN_SHARE_AUDIO])],
  });
  return { url: c.url, token: await t.toJwt() };
}

const quiet = async (p: Promise<unknown>) => { try { await p; } catch { /* salle ou participant déjà parti */ } };
export async function kick(room: string, identity: string) { const c = config(); if (c) await quiet(rooms(c).removeParticipant(room, identity)); }
export async function closeRoom(room: string) { const c = config(); if (c) await quiet(rooms(c).deleteRoom(room)); }

export async function verifyWebhook(body: string, authorization: string | null) {
  const c = config();
  if (!c || !authorization) return null;
  try { return await new WebhookReceiver(c.key, c.secret).receive(body, authorization); } catch { return null; }
}

import "server-only";
import { AccessToken, AudioCodec, DataPacket_Kind, EgressClient, EgressStatus, EncodedFileOutput, EncodedFileType, EncodingOptions, RoomServiceClient, S3Upload, TrackSource, WebhookReceiver, type EgressInfo } from "livekit-server-sdk";
import { storageTarget } from "./storage";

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

export interface Rights { role: string; audioOnly: boolean; mic: boolean; share: boolean }
/** Une liste vide voudrait dire « tout est permis » : sans aucune source, la publication elle-même est fermée. */
function sources(r: Rights) {
  const list = [...(r.mic ? [TrackSource.MICROPHONE] : []), ...(r.audioOnly ? [] : [TrackSource.CAMERA]), ...(r.share && r.role !== "GUEST" ? [TrackSource.SCREEN_SHARE, TrackSource.SCREEN_SHARE_AUDIO] : [])];
  return { canPublish: list.length > 0, canPublishSources: list };
}
const meta = (role: string) => JSON.stringify({ role });

/** Jeton de 10 minutes, valable pour une seule salle. Il ne donne aucun droit d'administration, même à l'hôte. */
export async function joinToken(p: Rights & { room: string; identity: string; name: string }) {
  const c = config()!;
  const t = new AccessToken(c.key, c.secret, { identity: p.identity, name: p.name, ttl: "10m", metadata: meta(p.role) });
  t.addGrant({
    room: p.room, roomJoin: true, canSubscribe: true, canPublishData: true, canUpdateOwnMetadata: true, ...sources(p),
  });
  return { url: c.url, token: await t.toJwt() };
}

const quiet = async (p: Promise<unknown>) => { try { await p; } catch { /* salle ou participant déjà parti */ } };
export async function kick(room: string, identity: string) { const c = config(); if (c) await quiet(rooms(c).removeParticipant(room, identity)); }
/** Applique tout de suite les droits aux personnes déjà dans la salle ; le jeton les porte pour les suivantes. */
export async function applyRights(room: string, people: (Rights & { identity: string })[]) {
  const c = config(); if (!c) return;
  await Promise.all(people.map((p) => quiet(rooms(c).updateParticipant(room, p.identity, { metadata: meta(p.role), permission: { canSubscribe: true, canPublishData: true, canUpdateMetadata: true, ...sources(p) } }))));
}
/** Annonce signée du serveur : le navigateur de la personne arrête son partage ou affiche pourquoi son micro s'est coupé. */
const tell = (c: NonNullable<ReturnType<typeof config>>, room: string, ids: string[], what: string) => quiet(rooms(c).sendData(room, new TextEncoder().encode(what), DataPacket_Kind.RELIABLE, { destinationIdentities: ids, topic: "host" }));
/** Coupe sans jamais rallumer : la personne garde la main sur son micro et sa caméra. */
export async function silence(room: string, ids: string[], what: "mic" | "camera" | "share") {
  const c = config(); if (!c || !ids.length) return;
  if (what === "share") return void (await tell(c, room, ids, what));
  const source = what === "mic" ? TrackSource.MICROPHONE : TrackSource.CAMERA, live = (await rooms(c).listParticipants(room).catch(() => [])).filter((p) => ids.includes(p.identity));
  const cut = live.flatMap((p) => p.tracks.filter((x) => x.source === source && !x.muted).map((x) => ({ id: p.identity, sid: x.sid }))); if (!cut.length) return;
  await Promise.all(cut.map((x) => quiet(rooms(c).mutePublishedTrack(room, x.id, x.sid, true))));
  await tell(c, room, [...new Set(cut.map((x) => x.id))], what);
}
export async function lowerHands(room: string) {
  const c = config(); if (!c) return;
  const up = (await rooms(c).listParticipants(room).catch(() => [])).filter((p) => p.attributes.main);
  await Promise.all(up.map((p) => quiet(rooms(c).updateParticipant(room, p.identity, { attributes: { main: "" } }))));
}
export async function rename(room: string, identity: string, name: string) { const c = config(); if (c) await quiet(rooms(c).updateParticipant(room, identity, { name })); }
export async function closeRoom(room: string) { const c = config(); if (c) await quiet(rooms(c).deleteRoom(room)); }

// ── Enregistrement ──────────────────────────────────────────────────

const egress = () => { const c = config()!; return new EgressClient(process.env.LIVEKIT_EGRESS_URL || c.url.replace(/^ws/, "http"), c.key, c.secret); };
/** Fichier que le service vidéo dépose lui-même dans le stockage privé. Son : MP3 à débit constant, donc découpable pour la transcription. */
export async function startCapture(room: string, key: string, video: boolean): Promise<string> {
  const { endpoint, bucket, accessKey, secret, region } = storageTarget();
  const file = new EncodedFileOutput({ fileType: video ? EncodedFileType.MP4 : EncodedFileType.MP3, filepath: key, disableManifest: true, output: { case: "s3", value: new S3Upload({ endpoint, bucket, accessKey, secret, region, forcePathStyle: true }) } });
  const info = await egress().startRoomCompositeEgress(room, file, video
    ? { layout: "speaker", encodingOptions: new EncodingOptions({ width: 1280, height: 720, framerate: 20, videoBitrate: 1200, audioBitrate: 64 }) }
    : { audioOnly: true, encodingOptions: new EncodingOptions({ audioCodec: AudioCodec.AC_MP3, audioBitrate: 64, audioFrequency: 44100 }) });
  return info.egressId;
}
export const stopCapture = async (id: string) => { if (config()) await quiet(egress().stopEgress(id)); };
export interface CaptureEnd { id: string; room: string; durationMs: number }
/** Null tant que l'enregistrement tourne. */
export function captureEnd(e: EgressInfo): CaptureEnd | null {
  if (![EgressStatus.EGRESS_COMPLETE, EgressStatus.EGRESS_FAILED, EgressStatus.EGRESS_ABORTED, EgressStatus.EGRESS_LIMIT_REACHED].includes(e.status)) return null;
  if (e.error) console.error(JSON.stringify({ at: "egress", status: EgressStatus[e.status], error: e.error.slice(0, 160) }));
  const f = e.fileResults[0], ns = f?.duration || (e.endedAt && e.startedAt ? e.endedAt - e.startedAt : BigInt(0));
  return { id: e.egressId, room: e.roomName, durationMs: Math.max(0, Math.round(Number(ns) / 1e6)) };
}
/** Relit un enregistrement dont la fin n'a pas été annoncée. « gone » : le service ne le connaît plus. */
export async function lookCapture(id: string): Promise<CaptureEnd | "running" | "gone"> { const [e] = await egress().listEgress({ egressId: id }); return e ? captureEnd(e) ?? "running" : "gone"; }

export async function verifyWebhook(body: string, authorization: string | null) {
  const c = config();
  if (!c || !authorization) return null;
  try { return await new WebhookReceiver(c.key, c.secret).receive(body, authorization); } catch { return null; }
}

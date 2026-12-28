import "server-only";
import { AwsClient } from "aws4fetch";

/** Stockage privé compatible S3. Les octets passent directement du navigateur au stockage, par liens signés et courts. */
export function storageConfig() {
  const { S3_ENDPOINT: endpoint, S3_BUCKET: bucket, S3_ACCESS_KEY_ID: id, S3_SECRET_ACCESS_KEY: secret, S3_REGION: region } = process.env;
  return endpoint && bucket && id && secret ? { base: `${endpoint.replace(/\/$/, "")}/${bucket}`, client: new AwsClient({ accessKeyId: id, secretAccessKey: secret, service: "s3", region: region || "auto", retries: 2 }) } : null;
}
function config() { const c = storageConfig(); if (!c) throw new Error("Stockage non configuré."); return c; }
export const objectKey = (tenantId: string, fileId: string) => `${tenantId}/${fileId}`;

async function sign(method: "GET" | "PUT", key: string, seconds: number, query: Record<string, string> = {}, headers: Record<string, string> = {}) {
  const { base, client } = config(), u = new URL(`${base}/${key}`);
  u.searchParams.set("X-Amz-Expires", String(seconds));
  for (const [k, v] of Object.entries(query)) u.searchParams.set(k, v);
  return (await client.sign(u.href, { method, headers, aws: { signQuery: true, allHeaders: true } })).url;
}
/** Destination remise au service d'enregistrement, qui dépose lui-même les fichiers. */
export function storageTarget() { config(); return { endpoint: process.env.S3_ENDPOINT!, bucket: process.env.S3_BUCKET!, accessKey: process.env.S3_ACCESS_KEY_ID!, secret: process.env.S3_SECRET_ACCESS_KEY!, region: process.env.S3_REGION || "auto" }; }
export async function readRange(key: string, from: number, to: number): Promise<Uint8Array<ArrayBuffer>> {
  const { base, client } = config(), r = await client.fetch(`${base}/${key}`, { headers: { range: `bytes=${from}-${to - 1}` }, signal: AbortSignal.timeout(30_000) });
  if (r.status !== 206) throw new Error(`Stockage : HTTP ${r.status}`);
  return new Uint8Array(await r.arrayBuffer());
}
/** La taille exacte fait partie de la signature : le stockage refuse tout autre contenu. */
export const uploadUrl = (key: string, size: number) => sign("PUT", key, 300, {}, { "content-type": "application/octet-stream", "content-length": String(size) });
export const downloadUrl = (key: string, o: { type: string; disposition: string; seconds: number }) => sign("GET", key, o.seconds, { "response-content-type": o.type, "response-content-disposition": o.disposition });
export async function storedSize(key: string): Promise<number | null> {
  const { base, client } = config(), r = await client.fetch(`${base}/${key}`, { method: "HEAD", signal: AbortSignal.timeout(8000) });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`Stockage : HTTP ${r.status}`);
  return Number(r.headers.get("content-length"));
}
export async function removeObject(key: string) {
  const { base, client } = config(), r = await client.fetch(`${base}/${key}`, { method: "DELETE", signal: AbortSignal.timeout(8000) });
  if (!r.ok && r.status !== 404) throw new Error(`Stockage : HTTP ${r.status}`);
}
export async function putMark(key: string) {
  const { base, client } = config(), r = await client.fetch(`${base}/${key}`, { method: "PUT", body: "1", signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error(`Stockage : HTTP ${r.status}`);
}
/** Mille premières clés, dans l'ordre alphabétique. */
export async function listKeys(prefix: string): Promise<string[]> {
  const { base, client } = config(), r = await client.fetch(`${base}?list-type=2&prefix=${encodeURIComponent(prefix)}`, { signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error(`Stockage : HTTP ${r.status}`);
  return [...(await r.text()).matchAll(/<Key>([^<]+)<\/Key>/g)].map((m) => decodeURIComponent(m[1]!));
}

import "server-only";
import { createPrivateKey, sign } from "node:crypto";
import { z } from "zod";
import type { PushPayload } from "@/domain/notify";

/**
 * Notifications de l'application Android, par Firebase. Seules des données partent : l'application choisit elle-même le
 * canal (sonnerie ou simple alerte), et un message portant la même étiquette remplace le précédent.
 */
const Account = z.object({ project_id: z.string().regex(/^[\w-]+$/), client_email: z.email(), private_key: z.string().includes("PRIVATE KEY") });
type Account = z.infer<typeof Account>;
let account: Account | null | undefined, access: { token: string; until: number } | null = null;
export function fcmConfig(): Account | null {
  if (account !== undefined) return account;
  const raw = process.env.FCM_SERVICE_ACCOUNT?.trim();
  if (!raw) return (account = null);
  try { return (account = Account.parse(JSON.parse(raw.startsWith("{") ? raw : Buffer.from(raw, "base64").toString()))); }
  catch { console.error(JSON.stringify({ at: "fcm", error: "FCM_SERVICE_ACCOUNT illisible" })); return (account = null); }
}
const PREFIX = "fcm:";
export const isPhone = (endpoint: string) => endpoint.startsWith(PREFIX);
export const phoneEndpoint = (token: string) => PREFIX + token;

/** Service d'essai local, jamais en production. */
const host = (real: string) => process.env.PUSH_TEST_ORIGIN || real;
async function token(a: Account): Promise<string> {
  if (access && access.until > Date.now()) return access.token;
  const now = Math.floor(Date.now() / 1000), part = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const body = `${part({ alg: "RS256", typ: "JWT" })}.${part({ iss: a.client_email, scope: "https://www.googleapis.com/auth/firebase.messaging", aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600 })}`;
  const r = await fetch(`${host("https://oauth2.googleapis.com")}/token`, { method: "POST", signal: AbortSignal.timeout(5000), body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${body}.${sign("RSA-SHA256", Buffer.from(body), createPrivateKey(a.private_key)).toString("base64url")}` }) });
  if (!r.ok) throw new Error(`jeton refusé (${r.status})`);
  const d = (await r.json()) as { access_token: string; expires_in: number };
  access = { token: d.access_token, until: Date.now() + (d.expires_in - 120) * 1000 };
  return access.token;
}

/** Ce qu'un téléphone doit faire : alerter, sonner, signaler un appel manqué sans bruit, ou cesser de sonner. */
export type PhoneMode = "alert" | "ring" | "missed" | "stop";
export function phoneData(mode: PhoneMode, tag: string, p: PushPayload | null): Record<string, string> {
  if (mode === "stop" || !p) return { stop: tag, body: JSON.stringify({ stop: tag }) };
  return { title: p.title, message: p.body, tag, channelId: { ring: "appels", missed: "manques", alert: "messages" }[mode], ...(mode === "ring" ? { categoryId: "appel" } : {}), body: JSON.stringify({ url: p.url, tag, mode }) };
}
/** « gone » : l'application a été désinstallée, ou son adresse a changé. */
export async function sendFcm(endpoint: string, data: Record<string, string>, ttl: number, urgent: boolean): Promise<"ok" | "gone" | "error"> {
  const a = fcmConfig();
  if (!a) return "error";
  const r = await fetch(`${host("https://fcm.googleapis.com")}/v1/projects/${a.project_id}/messages:send`, {
    method: "POST", redirect: "error", signal: AbortSignal.timeout(5000), headers: { authorization: `Bearer ${await token(a)}`, "content-type": "application/json" },
    body: JSON.stringify({ message: { token: endpoint.slice(PREFIX.length), data, android: { priority: urgent ? "HIGH" : "NORMAL", ttl: `${ttl}s` } } }),
  });
  if (r.ok) return "ok";
  if (r.status === 401) access = null;
  if (r.status === 404) return "gone";
  console.error(JSON.stringify({ at: "fcm", status: r.status }));
  return "error";
}

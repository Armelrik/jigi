import "dotenv/config";
import { randomInt, randomUUID } from "node:crypto";
export const BASE = process.env.E2E_URL ?? "http://localhost:3000";
export const PASSWORD = "Bonjour-Jigi-2027";
/** Client HTTP avec ses propres cookies et sa propre adresse (limites de débit indépendantes). */
export class Client {
  jar = new Map<string, string>(); ip = `10.${randomInt(255)}.${randomInt(255)}.${randomInt(255)}`; email = "";
  async raw(path: string, init: RequestInit = {}) {
    const r = await fetch(path.startsWith("http") ? path : BASE + path, { redirect: "manual", ...init, headers: { origin: BASE, "x-real-ip": this.ip, cookie: [...this.jar].map(([k, v]) => `${k}=${v}`).join("; "), ...(init.headers as Record<string, string>) } });
    for (const c of r.headers.getSetCookie()) { const [kv] = c.split(";"), i = kv!.indexOf("="); const k = kv!.slice(0, i), v = kv!.slice(i + 1); if (v) this.jar.set(k, v); else this.jar.delete(k); }
    return r;
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  async call(method: string, path: string, body?: unknown): Promise<{ status: number; body: any }> {
    const r = await this.raw(`/api/v1${path}`, { method, ...(body === undefined ? {} : { body: JSON.stringify(body), headers: { "content-type": "application/json" } }) });
    return { status: r.status, body: await r.json().catch(() => null) };
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  async ok(method: string, path: string, body?: unknown): Promise<any> { const r = await this.call(method, path, body); if (r.status !== 200) throw new Error(`${method} ${path} → ${r.status} ${JSON.stringify(r.body)}`); return r.body; }
}
export async function owner(name = "Awa Koné", organization = "Atelier Sahel") {
  const c = new Client(); c.email = `${randomUUID()}@exemple.test`;
  await c.ok("POST", "/auth/signup", { name, organization, email: c.email, password: PASSWORD }); return c;
}
export async function invited(by: Client, name: string, role = "MEMBER") {
  const c = new Client(); c.email = `${randomUUID()}@exemple.test`;
  const { url } = await by.ok("POST", "/invitations", { email: c.email, role });
  await c.ok("POST", "/invitations/accept", { token: (url as string).split("/").pop(), name, password: PASSWORD }); return c;
}

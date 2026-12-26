import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, test } from "node:test";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { BASE, Client, invited, owner } from "./client";

/** E-mails de messages non lus : second serveur Jigi avec e-mails actifs, dirigés vers un faux Brevo. */
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.APP_DATABASE_URL }) });
interface Mail { id: string; scheduledAt?: string; to: { email: string }[]; subject: string; textContent: string }
const mails: Mail[] = [], canceled: string[] = [], PORT = 3055, WITH = `http://localhost:${PORT}`; let app: ChildProcess, down = false;
const fake = createServer((q, r) => { let b = ""; q.on("data", (c) => (b += c)); q.on("end", () => { 
  if (q.method === "DELETE") { canceled.push(decodeURIComponent(q.url!.split("/").pop()!)); return r.writeHead(204).end(); }
  if (down) return r.writeHead(500).end("{}");
  const id = `<${randomUUID()}@essai>`; mails.push({ ...JSON.parse(b), id }); r.writeHead(201).end(JSON.stringify({ messageId: id }));
 }); });
before(async () => {
  await new Promise<void>((ok) => fake.listen(0, ok));
  app = spawn("node", ["node_modules/next/dist/bin/next", "start", "-p", String(PORT)], { stdio: "ignore", env: { ...process.env, BREVO_API_KEY: "essai", BREVO_API_URL: `http://localhost:${(fake.address() as AddressInfo).port}`, NODE_USE_ENV_PROXY: "" } });
  for (let i = 0; i < 80; i++) { if (await fetch(`${WITH}/api/v1/health`).then((r) => r.ok, () => false)) return; await new Promise((r) => setTimeout(r, 250)); } throw new Error("second serveur absent");
});
after(async () => { app.kill(); fake.close(); await prisma.$disconnect(); });
const to = (c: Client) => mails.filter((m) => m.to[0]!.email === c.email), wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Vieillit messages et présences, puis laisse un membre déclencher l'envoi. Chaque appel utilise une organisation neuve ou attend la minute. */
const as = <T>(org: string, fn: (tx: Pick<PrismaClient, "$executeRaw">) => Promise<T>) => prisma.$transaction(async (tx) => { await tx.$executeRaw`SELECT set_config('app.tenant_id', ${org}, true)`; return fn(tx); });
const age = (org: string, min: number) => as(org, async (tx) => { await tx.$executeRaw`UPDATE messages SET created_at = now() - make_interval(mins => ${min}::int)`; await tx.$executeRaw`UPDATE memberships SET last_seen_at = now() - interval '1 hour'`; });
const poke = async (c: Client) => { assert.equal((await c.raw(`${WITH}/api/v1/me`)).status, 200); await wait(700); };
async function team() {
  const a = await owner("Awa Koné", "Atelier Sahel"), p = await Promise.all(["Mention", "Prive", "Refus", "Silence"].map((n) => invited(a, `${n} Test`)));
  const org = (await a.ok("GET", "/me")).org.id as string, general = (await a.ok("GET", "/conversations"))[0].id as string, ids = new Map<string, string>((await a.ok("GET", "/members")).map((x: { name: string; id: string }) => [x.name, x.id])); return { a, p, org, general, ids };
}
const msg = (body: string) => ({ clientId: randomUUID(), body }), at = (n: string, id: string) => `@[${n}](${id})`;

test("mention et message privé non lus : un e-mail groupé, sans le texte, une seule fois", async () => {
  const { a, p: [m, q, no, mute], org, general, ids } = await team(); await q!.ok("PATCH", "/me", { locale: "en" }); await no!.ok("PATCH", "/push", { email: false }); await mute!.ok("PATCH", "/push", { notify: "NONE" });
  const all = ["Mention Test", "Refus Test", "Silence Test"].map((n) => at(n, ids.get(n)!)).join(" "); await a.ok("POST", `/conversations/${general}/messages`, msg(`${all} secret 4242`));
  for (const n of ["Mention Test", "Prive Test"]) { const { id } = await a.ok("POST", "/conversations", { kind: "DM", memberId: ids.get(n) }); await a.ok("POST", `/conversations/${id}/messages`, msg("secret 4242")); }
  await age(org, 45); await Promise.all([poke(a), poke(a), poke(a)]);
  assert.equal(to(m!).length, 1); assert.equal(to(m!)[0]!.subject, "2 messages vous attendent sur Jigi"); assert.match(to(m!)[0]!.textContent, /Awa Koné vous a écrit/); assert.match(to(m!)[0]!.textContent, /Awa Koné vous a mentionné dans #général/);
  assert.equal(to(q!).length, 1); assert.equal(to(q!)[0]!.subject, "A message is waiting for you on Jigi"); assert.match(to(q!)[0]!.textContent, /Awa Koné wrote to you/); assert.doesNotMatch(to(q!)[0]!.textContent, /général/);
  for (const c of [no, mute, a]) assert.equal(to(c!).length, 0); assert.ok(!JSON.stringify(mails).includes("4242"), "le texte des messages ne part jamais");
  const url = new URL(/https?:\/\/\S+/.exec(to(q!)[0]!.textContent)![0]); const r = await q!.raw(BASE + url.pathname + url.search); assert.equal(r.status, 303); assert.match(r.headers.get("location")!, /^\/messages\/[0-9a-f-]{36}$/);
  // Même deux heures plus tard, un message déjà signalé ne l'est pas de nouveau.
  await as(org, (tx) => tx.$executeRaw`UPDATE memberships SET mailed_at = now() - interval '3 hours'`); await wait(60_000); await age(org, 200); const n = mails.length; await poke(a); assert.equal(mails.length, n);
});
test("groupe : message non lu signalé avec le nom du groupe", async () => {
  const { a, p: [m, q], org, ids } = await team(); await q!.ok("PATCH", "/me", { locale: "en" });
  for (const name of ["Projet", undefined]) { const { id } = await a.ok("POST", "/conversations", { kind: "GROUP", name, memberIds: [ids.get("Mention Test"), ids.get("Prive Test")] }); await a.ok("POST", `/conversations/${id}/messages`, msg("secret 4242")); }
  await age(org, 45); await poke(a); assert.match(to(m!)[0]!.textContent, /Awa Koné : message dans le groupe Projet/); assert.match(to(m!)[0]!.textContent, /Awa Koné : message dans un groupe/); assert.match(to(q!)[0]!.textContent, /Awa Koné: message in the group Projet/);
});
/** Appel au serveur dont les e-mails sont actifs. */
const on = async (c: Client, method: string, path: string, body?: unknown) => { const r = await c.raw(`${WITH}/api/v1${path}`, { method, ...(body === undefined ? {} : { body: JSON.stringify(body), headers: { "content-type": "application/json" } }) }); assert.equal(r.status, 200, `${method} ${path}`); return r.json(); };
const away = (org: string) => as(org, (tx) => tx.$executeRaw`UPDATE memberships SET last_seen_at = now() - interval '1 hour'`);
test("personne absente : e-mail programmé à 30 min dès la mention, puis annulé si elle lit, refuse, part, ou si le message est supprimé", async () => {
  await Promise.all(["rien", "lu", "refus", "retrait", "supprimé", "en ligne", "sans mention"].map(async (what) => {
    const { a, p: [m], org, general, ids } = await team(), id = ids.get("Mention Test")!; if (what === "en ligne") await m!.ok("GET", "/me"); else await away(org);
    const sent = await on(a, "POST", `/conversations/${general}/messages`, msg(what === "sans mention" ? "Bonjour" : `${at("Mention Test", id)} secret 4242`)); await wait(900);
    const got = to(m!); if (what === "en ligne" || what === "sans mention") return assert.equal(got.length, 0, what);
    assert.equal(got.length, 1, what); const delay = (Date.parse(got[0]!.scheduledAt!) - Date.now()) / 60_000; assert.ok(delay > 28 && delay <= 30, `${delay}`); assert.ok(!got[0]!.textContent.includes("4242"));
    // Une seconde mention dans les 2 h n'ajoute pas d'e-mail.
    if (what === "rien") { await on(a, "POST", `/conversations/${general}/messages`, msg(at("Mention Test", id))); await wait(900); }
    if (what === "lu") await on(m!, "POST", `/conversations/${general}/read`, { seq: sent.seq }); if (what === "refus") await on(m!, "PATCH", "/push", { email: false });
    if (what === "retrait") await on(a, "DELETE", `/members/${id}`); if (what === "supprimé") await on(a, "DELETE", `/messages/${sent.id}`); await wait(900);
    assert.equal(to(m!).length, 1, what); assert.equal(canceled.includes(got[0]!.id), what !== "rien", what);
    if (what === "lu") { await away(org); await on(a, "POST", `/conversations/${general}/messages`, msg(at("Mention Test", id))); await wait(900); assert.equal(to(m!).length, 2, "une nouvelle mention est de nouveau signalée"); }
  }));
});
test("Brevo en panne à la programmation : le rattrapage prend le relais", async () => {
  const { a, p: [m], org, general, ids } = await team(); await away(org); down = true; await on(a, "POST", `/conversations/${general}/messages`, msg(at("Mention Test", ids.get("Mention Test")!))); await wait(900); down = false; assert.equal(to(m!).length, 0);
  await age(org, 45); await poke(a); assert.equal(to(m!).length, 1); assert.equal(to(m!)[0]!.scheduledAt, undefined);
});
test("ni trop récent, ni trop ancien, ni lu, ni supprimé, ni personne en ligne ; rien pour une autre organisation", async () => {
  const cases = await Promise.all(["récent", "ancien", "lu", "supprimé", "en ligne", "témoin"].map(async (what) => {
    const { a, p: [m], org, ids } = await team(), { id } = await a.ok("POST", "/conversations", { kind: "DM", memberId: ids.get("Mention Test") }), sent = await a.ok("POST", `/conversations/${id}/messages`, msg("x"));
    if (what === "lu") await m!.ok("POST", `/conversations/${id}/read`, { seq: sent.seq }); if (what === "supprimé") await a.ok("DELETE", `/messages/${sent.id}`);
    await age(org, what === "récent" ? 5 : what === "ancien" ? 5000 : 45); if (what === "en ligne") await as(org, (tx) => tx.$executeRaw`UPDATE memberships SET last_seen_at = now()`); return { what, a, m: m! };
  }));
  await Promise.all(cases.map((c) => poke(c.a))); for (const c of cases) assert.equal(to(c.m).length, c.what === "témoin" ? 1 : 0, c.what);
});
test("lien ouvert sans être connecté : la connexion ramène au bon espace", async () => {
  const a = await owner(), org = (await a.ok("GET", "/me")).org.id, r = await new Client().raw(`/ouvrir?espace=${org}&vers=%2Fdaily`), at = r.headers.get("location")!; assert.match(at, /^\/connexion\?suite=%2Fouvrir/);
  const next = async (path: string) => { const x = await a.raw(path); return (await x.text()).match(/NEXT_REDIRECT;\w+;([^;]+);/)?.[1]!.replaceAll("\\u0026", "&") ?? x.headers.get("location"); }; assert.equal(await next(at), `/ouvrir?espace=${org}&vers=%2Fdaily`); assert.equal(await next(`/connexion?suite=${encodeURIComponent("/ouvrir?espace=x&vers=//pirate.test")}`), "/");
});
test("rappel de Daily : la notification ouvre bien le Daily", async () => {
  const a = await owner(), org = (await a.ok("GET", "/me")).org.id, open = async (v: string) => (await a.raw(`/ouvrir?espace=${org}&vers=${encodeURIComponent(v)}`)).headers.get("location");
  assert.equal(await open("/daily"), "/daily"); assert.equal(await open("/messages"), "/messages"); assert.equal(await open("//pirate.test"), "/"); assert.equal(await open("/daily/../x"), "/");
});

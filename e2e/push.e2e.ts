import assert from "node:assert/strict";
import { createDecipheriv, createECDH, hkdfSync, randomBytes, randomUUID } from "node:crypto";
import { createServer, type IncomingHttpHeaders } from "node:http";
import { after, before, test } from "node:test";
import { PrismaPg } from "@prisma/adapter-pg";
import { chromium, type Browser } from "playwright";
import { PrismaClient } from "../src/generated/prisma/client";
import { BASE, Client, PASSWORD, invited, owner } from "./client";

/** Service de notification simulé (PUSH_TEST_ORIGIN), qui déchiffre comme le ferait un navigateur. */
const ORIGIN = "http://localhost:3999";
interface Got { title: string; body: string; url: string; tag: string; headers: IncomingHttpHeaders }
class Device {
  ecdh = createECDH("prime256v1"); auth = randomBytes(16); id = randomUUID(); got: Got[] = []; status = 201; pub = this.ecdh.generateKeys(); endpoint = `${ORIGIN}/${this.id}`;
  keys = { p256dh: this.pub.toString("base64url"), auth: this.auth.toString("base64url") };
  open(b: Buffer) { // RFC 8188 et 8291
    const salt = b.subarray(0, 16), n = b[20]!, as = b.subarray(21, 21 + n), body = b.subarray(21 + n), h = (k: Buffer, s: Buffer, i: Buffer, l: number) => Buffer.from(hkdfSync("sha256", k, s, i, l));
    const ikm = h(this.ecdh.computeSecret(as), this.auth, Buffer.concat([Buffer.from("WebPush: info\0"), this.pub, as]), 32);
    const d = createDecipheriv("aes-128-gcm", h(ikm, salt, Buffer.from("Content-Encoding: aes128gcm\0"), 16), h(ikm, salt, Buffer.from("Content-Encoding: nonce\0"), 12)); d.setAuthTag(body.subarray(-16));
    const t = Buffer.concat([d.update(body.subarray(0, -16)), d.final()]); return JSON.parse(t.subarray(0, t.lastIndexOf(2)).toString()) as Got;
  }
  async next(n = 1) { for (let i = 0; i < 60 && this.got.length < n; i++) await new Promise((r) => setTimeout(r, 50)); assert.equal(this.got.length, n); return this.got[n - 1]!; }
}
const devices = new Map<string, Device>(), quiet = () => new Promise((r) => setTimeout(r, 700)), msg = (body: string) => ({ clientId: randomUUID(), body });
const server = createServer((q, r) => { const c: Buffer[] = []; q.on("data", (x) => c.push(x)); q.on("end", () => { const d = devices.get(q.url!.slice(1)); if (d && d.status < 300) d.got.push({ ...d.open(Buffer.concat(c)), headers: q.headers }); r.writeHead(d?.status ?? 404).end(); }); });
async function device(c: Client) { const d = new Device(); devices.set(d.id, d); await c.ok("POST", "/push", { endpoint: d.endpoint, keys: d.keys }); return d; }
let a: Client, m: Client, general: string, dm: string, mid: string, tenant: string, browser: Browser;
before(async () => {
  await new Promise<void>((r) => server.listen(3999, r)); a = await owner(); m = await invited(a, "Moussa Traoré"); general = (await a.ok("GET", "/conversations"))[0].id;
  const me = await m.ok("GET", "/me"); mid = me.membershipId; tenant = me.org.id; dm = (await a.ok("POST", "/conversations", { kind: "DM", memberId: mid })).id; browser = await chromium.launch({ channel: "chromium" }); // le Chromium allégé refuse toute notification
});
after(async () => { await browser?.close(); server.close(); });

test("alerte chiffrée, sans texte par défaut ; canal silencieux sauf mention", async () => {
  const d = await device(m), own = await device(a);
  await a.ok("POST", `/conversations/${dm}/messages`, msg("texte confidentiel")); const g = await d.next();
  assert.deepEqual([g.title, g.body, g.tag], ["Awa Koné", "Nouveau message", dm]); assert.equal(g.url, `/ouvrir?espace=${tenant}&vers=${encodeURIComponent(`/messages/${dm}`)}`); assert.match(g.headers.authorization ?? "", /^(vapid|WebPush) /i); assert.equal(g.headers.urgency, "high");
  await a.ok("POST", `/conversations/${general}/messages`, msg("bruit")); await quiet(); assert.equal(d.got.length, 1);
  await a.ok("POST", `/conversations/${general}/messages`, msg(`salut @[Moussa Traoré](${mid})`)); assert.equal((await d.next(2)).body, "Vous a mentionné");
  await m.ok("PATCH", "/push", { notify: "ALL", preview: true }); await a.ok("POST", `/conversations/${general}/messages`, msg("réunion à 15 h")); const p = await d.next(3); assert.deepEqual([p.title, p.body], ["Awa Koné · #général", "réunion à 15 h"]);
  await m.ok("PATCH", "/me", { presence: "DND" }); await a.ok("POST", `/conversations/${dm}/messages`, msg("x")); await quiet(); assert.equal(d.got.length, 3); await m.ok("PATCH", "/me", { presence: "AUTO" });
  assert.equal(own.got.length, 0, "jamais d'alerte pour ses propres messages");
});
test("groupe : alerte comme une discussion privée, avec le nom du groupe", async () => {
  const third = await invited(a, "Issa Groupe"), d = await device(third), tid = (await third.ok("GET", "/me")).membershipId, add = async (name?: string) => (await a.ok("POST", "/conversations", { kind: "GROUP", name, memberIds: [mid, tid] })).id;
  await a.ok("POST", `/conversations/${await add("Projet")}/messages`, msg("confidentiel")); const g = await d.next(); assert.deepEqual([g.title, g.body], ["Awa Koné · Projet", "Nouveau message"]);
  await a.ok("POST", `/conversations/${await add()}/messages`, msg("x")); assert.equal((await d.next(2)).title, "Awa Koné · Groupe");
});
test("réunions : invitation, modification, annulation", async () => {
  const d = await device(m), startAt = new Date(Date.now() + 86_400_000).toISOString(), { meeting } = await a.ok("POST", "/meetings", { kind: "SCHEDULED", title: "Budget", startAt, durationMin: 30, inviteeIds: [mid] });
  assert.match((await d.next()).title, /invitation/); await a.ok("PATCH", `/meetings/${meeting.id}`, { title: "Budget 2" }); assert.match((await d.next(2)).title, /modifiée/); await a.ok("DELETE", `/meetings/${meeting.id}`); assert.match((await d.next(3)).title, /annulée/);
});
test("appareil : adresse interne refusée, abonnement expiré retiré, compte changé, déconnexion, membre retiré", async () => {
  const d = await device(m); for (const endpoint of ["http://169.254.169.254/x", "https://exemple.test/x", `${ORIGIN}.exemple.test/x`]) assert.equal((await m.call("POST", "/push", { endpoint, keys: d.keys })).status, 422);
  assert.equal((await new Client().call("POST", "/push", { endpoint: d.endpoint, keys: d.keys })).status, 401);
  const send = async () => { await a.ok("POST", `/conversations/${dm}/messages`, msg("x")); await quiet(); };
  d.status = 410; await send(); d.status = 201; await send(); assert.equal(d.got.length, 0, "abonnement expiré oublié");
  const shared = await device(m); await a.ok("POST", "/push", { endpoint: shared.endpoint, keys: shared.keys }); await send(); assert.equal(shared.got.length, 0, "téléphone passé à un autre compte");
  assert.equal((await m.ok("POST", "/push/test", { endpoint: shared.endpoint })).sent, false);
  const out = await device(m); await send(); assert.equal(out.got.length, 1); await m.ok("POST", "/auth/logout"); await send(); assert.equal(out.got.length, 1, "plus rien après déconnexion");
  await m.ok("POST", "/auth/login", { email: m.email, password: PASSWORD }); const last = await device(m); await a.ok("DELETE", `/members/${mid}`); await send(); assert.equal(last.got.length, 0, "membre retiré");
});
test("ouverture d'une notification : bon espace, jamais ailleurs", async () => {
  const x = await owner("Paul Autre", "Autre"), foreign = (await x.ok("GET", "/me")).org.id, to = `/messages/${general}`, loc = async (c: Client, q: string) => (await c.raw(`/ouvrir?${q}`)).headers.get("location");
  assert.equal(await loc(a, `espace=${tenant}&vers=${encodeURIComponent(to)}`), to); assert.equal(await loc(a, `espace=${foreign}&vers=/reunions`), "/"); assert.equal(await loc(a, `espace=${tenant}&vers=//pirate.test`), "/"); assert.equal(await loc(new Client(), `espace=${tenant}&vers=${to}`), `/connexion?suite=${encodeURIComponent(`/ouvrir?espace=${tenant}&vers=${encodeURIComponent(to)}`)}`);
});
test("navigateur : activation, affichage et clic", async () => {
  const d = new Device(); devices.set(d.id, d); const ctx = await browser.newContext({ locale: "fr-FR", permissions: ["notifications"] });
  // Chromium sans interface n'a pas de service push : l'abonnement est simulé, le service worker est le vrai.
  await ctx.addInitScript("globalThis.__name = (f) => f");
  await ctx.addInitScript(({ endpoint, keys }) => {
    if (!("PushManager" in window)) return; let sub: unknown = sessionStorage.getItem("s") ? {} : null; const make = () => ({ endpoint, options: {}, toJSON: () => ({ endpoint, keys }), unsubscribe: async () => { sub = null; sessionStorage.removeItem("s"); return true; } });
    if (sub) sub = make(); PushManager.prototype.getSubscription = async () => sub as PushSubscription; PushManager.prototype.subscribe = async () => { sessionStorage.setItem("s", "1"); return (sub = make()) as unknown as PushSubscription; }; Notification.requestPermission = async () => "granted";
  }, { endpoint: d.endpoint, keys: d.keys });
  const p = await ctx.newPage(); p.setDefaultTimeout(12_000); const cdp = await ctx.newCDPSession(p), regs: { registrationId: string }[] = []; cdp.on("ServiceWorker.workerRegistrationUpdated", (e) => regs.push(...e.registrations)); await cdp.send("ServiceWorker.enable");
  await p.goto(`${BASE}/connexion`); await p.getByLabel("Adresse e-mail").fill(a.email); await p.getByLabel("Mot de passe", { exact: true }).fill(PASSWORD); await p.getByRole("button", { name: "Se connecter" }).click(); await p.getByRole("heading", { name: /^Bonjour/ }).waitFor();
  await p.goto(`${BASE}/parametres`); await p.getByRole("button", { name: "Activer sur cet appareil" }).click(); await p.getByText("Activées sur cet appareil.").waitFor(); await p.getByRole("button", { name: "Envoyer un essai" }).click(); const g = await d.next(); await p.getByText("Essai envoyé.").waitFor(); await p.getByRole("heading", { name: "Notifications" }).scrollIntoViewIfNeeded(); await p.screenshot({ path: "e2e/shots/notifications.png" });
  await p.reload(); await p.getByRole("button", { name: "Désactiver" }).waitFor();
  // Relevé dans le service worker, une fois l'affichage accepté : interrogée trop tôt, la liste getNotifications() de Chromium se vide parfois.
  const w = ctx.serviceWorkers()[0]!; await w.evaluate(() => { const g = globalThis as unknown as { seen: unknown[]; registration: ServiceWorkerRegistration }, r = g.registration, show = r.showNotification.bind(r); g.seen = []; r.showNotification = async (title, o) => { await show(title, o); g.seen.push({ title, body: o?.body }); }; });
  const shown = () => w.evaluate(() => (globalThis as unknown as { seen: { title: string; body: string }[] }).seen);
  await cdp.send("ServiceWorker.deliverPushMessage", { origin: BASE, registrationId: regs[0]!.registrationId, data: JSON.stringify(g) }); for (let i = 0; i < 40 && !(await shown()).length; i++) await p.waitForTimeout(50); assert.deepEqual(await shown(), [{ title: g.title, body: g.body }]);
  await p.getByRole("button", { name: "Désactiver" }).click(); await p.getByRole("button", { name: "Activer sur cet appareil" }).waitFor(); assert.equal((await a.ok("POST", "/push/test", { endpoint: d.endpoint })).sent, false);
});

test("rappels : réunion et Daily, une seule fois, sauf pour qui a décliné ou déjà répondu", async () => {
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.APP_DATABASE_URL }) }), o = await owner(), [p, q] = await Promise.all([invited(o, "Issa Ba"), invited(o, "Lina Sow")]), people = await o.ok("GET", "/members"), id = (n: string) => people.find((x: { name: string }) => x.name === n).id;
  const { meeting } = await o.ok("POST", "/meetings", { kind: "SCHEDULED", title: "Comité", startAt: new Date(Date.now() + 8 * 60_000).toISOString(), inviteeIds: [id("Issa Ba"), id("Lina Sow")] }); await q.ok("POST", `/meetings/${meeting.id}/rsvp`, { response: "DECLINED" });
  const at = new Date(Date.now() + 20 * 60_000), late = at.getUTCHours() === 0 && at.getUTCMinutes() < 20, conversationId = (await o.ok("GET", "/conversations"))[0].id; // juste avant minuit, l'échéance tomberait demain
  const daily = await o.ok("POST", "/daily", { conversationId, days: [1, 2, 3, 4, 5, 6, 7], dueTime: late ? "23:59" : at.toISOString().slice(11, 16), timezone: "UTC", questions: ["Q"] }); await o.ok("POST", `/daily/${daily.id}/response`, { answers: ["fait"] });
  const [dev, dq, dhost] = await Promise.all([device(p), device(q), device(o)]);
  // L'espace est retrouvé par la connexion : /me déclencherait le rappel trop tôt.
  const u = await prisma.user.findUniqueOrThrow({ where: { email: o.email } }), tenantId = (await prisma.session.findFirstOrThrow({ where: { userId: u.id } })).activeTenantId!;
  await prisma.$transaction(async (tx) => { await tx.$executeRaw`SELECT set_config('app.tenant_id', ${tenantId}, true)`; await tx.meeting.update({ where: { id: meeting.id }, data: { createdAt: new Date(Date.now() - 3_600_000) } }); }); await prisma.$disconnect();
  await Promise.all([o, p, q].map((c) => c.ok("GET", "/me"))); await quiet(); await quiet();
  const titles = (d: Device) => d.got.map((g) => g.title).sort(); assert.deepEqual(titles(dev), ["Daily · #général", "Réunion dans 8 min"]); assert.deepEqual(titles(dq), ["Daily · #général"]); assert.deepEqual(titles(dhost), ["Réunion dans 8 min"]); assert.equal(dev.got.find((g) => g.title.startsWith("Réunion"))!.body, "Touchez pour rejoindre");
});

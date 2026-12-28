import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { after, before, test } from "node:test";
import { AwsClient } from "aws4fetch";
import { chromium, type Browser, type Page } from "playwright";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { BASE, Client, PASSWORD, invited, owner } from "./client";

/** Messages épinglés, sondages, envoi programmé. */
import type { Prisma } from "../src/generated/prisma/client";
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.APP_DATABASE_URL }) });
/** Lecture directe dans la base, avec les mêmes règles de cloisonnement que le serveur. */
const inside = async <T,>(fn: (tx: Prisma.TransactionClient) => Promise<T>) => { const { org } = await a.ok("GET", "/me"); return prisma.$transaction(async (tx) => { await tx.$executeRaw`SELECT set_config('app.tenant_id', ${org.id}, true)`; return fn(tx); }); };
let a: Client, m: Client, l: Client, foreign: Client, browser: Browser, channel: string;
const errors: string[] = []; mkdirSync("e2e/shots", { recursive: true });
const post = (c: Client, id: string, body: string) => c.ok("POST", `/conversations/${id}/messages`, { clientId: randomUUID(), body });
const poll = (c: Client, id: string, p: object = {}) => c.call("POST", `/conversations/${id}/polls`, { clientId: randomUUID(), question: "Où déjeuner ?", options: ["Maquis", "Bureau", "Marché"], ...p });
const read = async (c: Client, id: string) => (await c.ok("GET", `/conversations/${id}/messages`)).messages;
before(async () => { a = await owner(); [m, l] = [await invited(a, "Moussa Traoré"), await invited(a, "Lina Sow")]; foreign = await owner("Paul", "Autre"); channel = (await a.ok("GET", "/conversations")).find((c: { kind: string }) => c.kind === "CHANNEL").id; await m.ok("POST", `/conversations/${channel}/members`, {}); browser = await chromium.launch(); });
after(async () => { await browser?.close(); await prisma.$disconnect(); });

test("épingles : chaque membre épingle et détache ; un message supprimé se détache ; rien pour les autres", async () => {
  const x = await post(a, channel, "Code du portail : 4521"), y = await post(m, channel, "Réunion lundi");
  await m.ok("POST", `/messages/${x.id}/pin`, { pinned: true }); await a.ok("POST", `/messages/${y.id}/pin`, { pinned: true }); await a.ok("POST", `/messages/${y.id}/pin`, { pinned: true });
  assert.deepEqual((await a.ok("GET", `/conversations/${channel}/pins`)).map((p: { body: string }) => p.body), ["Réunion lundi", "Code du portail : 4521"]); assert.equal((await read(m, channel)).find((r: { id: string }) => r.id === x.id).pinned, true);
  assert.equal((await foreign.call("GET", `/conversations/${channel}/pins`)).status, 404); assert.equal((await foreign.call("POST", `/messages/${x.id}/pin`, { pinned: false })).status, 404);
  await m.ok("DELETE", `/messages/${y.id}`); await a.ok("POST", `/messages/${x.id}/pin`, { pinned: false }); assert.deepEqual(await a.ok("GET", `/conversations/${channel}/pins`), []);
  const { id: dm } = await a.ok("POST", "/conversations", { kind: "DM", memberId: (await m.ok("GET", "/me")).membershipId }), z = await post(a, dm, "Privé"); assert.equal((await l.call("POST", `/messages/${z.id}/pin`, { pinned: true })).status, 404);
});

test("sondage : une ou plusieurs réponses, vote changé ou retiré, anonymat réel, clôture par l'auteur", async () => {
  const [ma, mm] = [(await a.ok("GET", "/me")).membershipId, (await m.ok("GET", "/me")).membershipId], p = (await poll(m, channel)).body, [o1, o2] = p.poll.options; assert.equal(p.kind, "POLL");
  const vote = (c: Client, id: string, ...optionIds: string[]) => c.call("POST", `/messages/${id}/vote`, { optionIds }), state = async (c: Client, id: string) => (await read(c, channel)).find((r: { id: string }) => r.id === id).poll;
  assert.equal((await vote(a, p.id, o1.id, o2.id)).status, 422); assert.equal((await vote(a, p.id, randomUUID())).status, 404); assert.equal((await vote(foreign, p.id, o1.id)).status, 404);
  await Promise.all([vote(a, p.id, o1.id), vote(m, p.id, o1.id), vote(a, p.id, o1.id)]); await vote(a, p.id, o2.id); let s = await state(a, p.id); assert.deepEqual([s.voters, s.mine, s.options.map((o: { by: string[] }) => o.by)], [2, [o2.id], [[mm], [ma], []]]);
  await vote(a, p.id); s = await state(a, p.id); assert.deepEqual([s.voters, s.mine], [1, []]);
  const secret = (await poll(a, channel, { multiple: true, anonymous: true })).body, [s1, s2] = secret.poll.options; assert.equal((await vote(m, secret.id, s1.id, s2.id)).status, 200); s = await state(a, secret.id); assert.deepEqual([s.voters, s.mine, s.options.map((o: { votes: number; by: null }) => [o.votes, o.by])], [1, [], [[1, null], [1, null], [0, null]]]); assert.ok(!JSON.stringify(s).includes(mm));
  assert.equal((await m.call("POST", `/messages/${secret.id}/close`, {})).status, 403); await a.ok("POST", `/messages/${secret.id}/close`, {}); assert.equal((await vote(m, secret.id, s1.id)).status, 409); assert.equal((await state(m, secret.id)).closed, true);
  for (const bad of [{ options: ["Seule"] }, { options: ["Oui", "oui"] }, { question: " " }]) assert.equal((await poll(a, channel, bad)).status, 422); assert.equal((await m.call("PATCH", `/messages/${p.id}`, { body: "Autre question" })).status, 403);
  await m.ok("DELETE", `/messages/${p.id}`); assert.equal(await state(a, p.id), null); assert.equal(await inside((tx) => tx.poll.count({ where: { messageId: p.id } })), 0);
});

test("envoi programmé : privé à son auteur, envoyé une seule fois à l'heure dite, refusé si l'accès est perdu", async () => {
  const plan = (c: Client, id: string, body: string, ms = 3_600_000) => c.call("POST", `/conversations/${id}/scheduled`, { body, sendAt: new Date(Date.now() + ms).toISOString() }), list = (c: Client, id = channel) => c.ok("GET", `/conversations/${id}/scheduled`);
  assert.equal((await plan(a, channel, "hier", -60_000)).status, 422); assert.equal((await plan(a, channel, "trop loin", 400 * 86_400_000)).status, 422); assert.equal((await plan(foreign, channel, "x")).status, 404);
  const one = (await plan(a, channel, "Bonne semaine à tous")).body, two = (await plan(a, channel, "À annuler")).body; assert.deepEqual(await list(m), []); assert.equal((await list(a)).length, 2); for (const c of [m, foreign]) for (const v of ["POST", "DELETE"]) assert.equal((await c.call(v, `/scheduled/${one.id}`, v === "POST" ? {} : undefined)).status, 404);
  await a.ok("DELETE", `/scheduled/${two.id}`); const now = (await plan(a, channel, "Tout de suite")).body; await a.ok("POST", `/scheduled/${now.id}`, {}); assert.equal((await read(m, channel)).at(-1).body, "Tout de suite");
  // Une personne retirée d'un groupe ne peut plus y écrire, même avec un message programmé avant.
  const { id: group } = await a.ok("POST", "/conversations", { kind: "GROUP", memberIds: [(await m.ok("GET", "/me")).membershipId, (await l.ok("GET", "/me")).membershipId] }), lost = (await plan(m, group, "Trop tard")).body; await a.ok("DELETE", `/conversations/${group}/members?memberId=${(await m.ok("GET", "/me")).membershipId}`);
  assert.equal((await inside((tx) => tx.scheduledMessage.updateMany({ where: { id: { in: [one.id, lost.id] } }, data: { sendAt: new Date(Date.now() - 1000) } }))).count, 2);
  const t0 = Date.now(); while (Date.now() - t0 < 25_000 && !(await read(m, channel)).some((x: { body: string }) => x.body === "Bonne semaine à tous")) { await Promise.all([a, m, l].map((c) => c.ok("GET", "/conversations"))); await new Promise((r) => setTimeout(r, 1000)); }
  await new Promise((r) => setTimeout(r, 800)); const got = (await read(m, channel)).filter((x: { body: string }) => x.body === "Bonne semaine à tous"); assert.deepEqual(got.map((x: { senderName: string }) => x.senderName), ["Awa Koné"]); assert.deepEqual(await list(a), []);
  assert.ok(!(await read(a, group)).some((x: { body: string }) => x.body === "Trop tard")); assert.equal((await inside((tx) => tx.scheduledMessage.findUnique({ where: { id: lost.id } })))?.failed, true); await a.ok("DELETE", `/members/${(await l.ok("GET", "/me")).membershipId}`).catch(() => null);
});

test("à l'heure dite, sans personne en ligne : la tâche planifiée envoie, une fois, et seulement avec son secret", { skip: !process.env.CRON_SECRET || !process.env.S3_BUCKET }, async () => {
  const cron = (secret?: string) => fetch(`${BASE}/api/v1/cron`, { headers: secret ? { authorization: `Bearer ${secret}` } : {} }), org = (await a.ok("GET", "/me")).org.id, e = process.env, s3 = new AwsClient({ accessKeyId: e.S3_ACCESS_KEY_ID!, secretAccessKey: e.S3_SECRET_ACCESS_KEY!, service: "s3", region: e.S3_REGION || "auto" }), base = `${e.S3_ENDPOINT!.replace(/\/$/, "")}/${e.S3_BUCKET}`, dir = `reveil/${new URL(e.APP_URL!).hostname}/`;
  const marks = async () => [...(await (await s3.fetch(`${base}?list-type=2&prefix=${encodeURIComponent(dir)}`)).text()).matchAll(/<Key>([^<]+)<\/Key>/g)].map((x) => x[1]!).filter((k) => k.endsWith(org));
  assert.equal((await cron()).status, 401); assert.equal((await cron("x".repeat(64))).status, 401);
  for (const k of await marks()) await s3.fetch(`${base}/${k}`, { method: "DELETE" });
  const sendAt = new Date(Date.now() + 3_600_000), { id } = await a.ok("POST", `/conversations/${channel}/scheduled`, { body: "Parti tout seul", sendAt: sendAt.toISOString() });
  let left = await marks(); for (let i = 0; !left.length && i < 20; i++) { await new Promise((r) => setTimeout(r, 300)); left = await marks(); } assert.equal(left.length, 1, "un repère à l'heure de l'envoi");
  assert.equal((await cron(e.CRON_SECRET)).status, 200); assert.equal((await marks()).length, 1, "trop tôt : rien ne bouge");
  await inside((tx) => tx.scheduledMessage.update({ where: { id }, data: { sendAt: new Date(Date.now() - 1000) } })); await s3.fetch(`${base}/${dir}${new Date(Date.now() - 60_000).toISOString().slice(0, 16).replace(/\D/g, "")}/${org}`, { method: "PUT", body: "1" });
  await Promise.all([cron(e.CRON_SECRET), cron(e.CRON_SECRET)]); assert.equal(await inside((tx) => tx.scheduledMessage.count({ where: { id } })), 0); assert.equal((await read(m, channel)).filter((x: { body: string }) => x.body === "Parti tout seul").length, 1); assert.equal((await marks()).length, 1);
  for (const k of await marks()) await s3.fetch(`${base}/${k}`, { method: "DELETE" });
});
test("à l'écran : épingler, voter à deux, programmer puis modifier, sur ordinateur et téléphone", async () => {
  const open = async (c: Client, opts: object): Promise<Page> => { const p = await (await browser.newContext({ locale: "fr-FR", ...opts })).newPage(); p.setDefaultTimeout(12_000); p.on("pageerror", (e) => errors.push(e.message)); await p.goto(`${BASE}/connexion`); await p.getByLabel("Adresse e-mail").fill(c.email); await p.getByLabel("Mot de passe", { exact: true }).fill(PASSWORD); await p.getByRole("button", { name: "Se connecter" }).click(); await p.getByRole("heading", { name: /^Bonjour/ }).waitFor(); await p.goto(`${BASE}/messages/${channel}`); return p; };
  const [pa, pm] = await Promise.all([open(a, { viewport: { width: 1280, height: 860 } }), open(m, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, colorScheme: "dark" })]);
  await pa.getByLabel("Ajouter au message").click(); await pa.getByRole("button", { name: "Créer un sondage" }).click(); await pa.getByLabel("Question").fill("Quel jour pour la formation ?"); await pa.getByLabel("Réponse 1", { exact: true }).fill("Mardi"); await pa.getByLabel("Réponse 2", { exact: true }).fill("Jeudi"); await pa.getByRole("button", { name: "Ajouter une réponse" }).click(); await pa.getByLabel("Réponse 3", { exact: true }).fill("Vendredi"); await pa.screenshot({ path: "e2e/shots/sondage-creer.png" }); await pa.getByRole("button", { name: "Publier le sondage" }).click();
  const card = (p: Page) => p.getByTestId("poll").filter({ hasText: "formation" }); await card(pm).getByRole("radio", { name: /Jeudi/ }).click(); await card(pa).getByRole("radio", { name: "Jeudi : 1" }).waitFor(); await card(pa).getByRole("radio", { name: /Jeudi/ }).click(); await card(pm).getByRole("radio", { name: "Jeudi : 2" }).waitFor(); assert.equal(await card(pm).getByText("Terminer le sondage").count(), 0);
  const row = pa.getByTestId("message").filter({ hasText: "Tout de suite" }).last(); await row.hover(); await row.getByLabel("Épingler").click(); await pm.getByLabel("Messages épinglés (1)").waitFor(); await pa.screenshot({ path: "e2e/shots/messages-plus.png" }); await pm.waitForTimeout(400); await pm.screenshot({ path: "e2e/shots/messages-plus-mobile.png" });
  await pm.getByLabel("Messages épinglés (1)").click(); await pm.getByRole("dialog").getByRole("button", { name: "Détacher" }).click(); await pm.getByRole("button", { name: "Messages épinglés (1)" }).waitFor({ state: "detached" });
  await pm.getByLabel("Écrire un message").fill("Pensez au rapport"); await pm.getByLabel("Ajouter au message").click(); await pm.screenshot({ path: "e2e/shots/menu-plus-mobile.png" }); await pm.getByRole("button", { name: "Programmer l'envoi" }).click(); await pm.getByRole("button", { name: "Lundi à 8 h" }).click(); assert.match(await pm.getByLabel("Date et heure").inputValue(), /T08:00$/); assert.equal(new Date(await pm.getByLabel("Date et heure").inputValue()).getDay(), 1); await pm.screenshot({ path: "e2e/shots/programmer-mobile.png" }); await pm.getByRole("button", { name: "Programmer", exact: true }).click();
  await pm.getByRole("button", { name: "1 message programmé" }).click(); assert.equal(await pm.getByLabel("Écrire un message").inputValue(), ""); await pm.waitForTimeout(300); await pm.screenshot({ path: "e2e/shots/programmes-mobile.png" }); await pm.getByRole("button", { name: "Modifier", exact: true }).last().click(); await pm.waitForFunction(() => (document.querySelector("textarea") as HTMLTextAreaElement).value === "Pensez au rapport"); await pm.getByRole("button", { name: "1 message programmé" }).waitFor({ state: "detached" });
  assert.ok(await pm.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); assert.deepEqual(errors, []);
});

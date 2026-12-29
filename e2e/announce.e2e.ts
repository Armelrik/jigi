/** Annonces : droits, confirmation, suivi nominatif réservé, vocal écouté, accueil. */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import { chromium, type Browser, type Page } from "playwright";
import { BASE, Client, PASSWORD, invited, owner } from "./client";

let browser: Browser, a: Client, m: Client, n: Client, channel: string; const ids: Record<string, string> = {};
before(async () => {
  browser = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"], proxy: process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: "localhost" } : undefined });
  a = await owner(); m = await invited(a, "Moussa Traoré"); n = await invited(a, "Naba Ouédraogo"); channel = (await a.ok("GET", "/conversations")).find((c: { kind: string }) => c.kind === "CHANNEL").id;
  for (const p of await a.ok("GET", "/members")) ids[p.name] = p.id;
});
after(() => browser?.close());
const post = (c: Client, body: object, id = channel) => c.call("POST", `/conversations/${id}/messages`, { clientId: randomUUID(), announce: true, ...body });
const see = async (c: Client, id: string) => (await c.ok("GET", `/conversations/${channel}/messages`)).messages.find((x: { id: string }) => x.id === id);
/** Une seconde de son, au format WAV. */
const wav = () => { const d = 8000, b = Buffer.alloc(44 + d, 128); b.write("RIFF", 0); b.writeUInt32LE(36 + d, 4); b.write("WAVEfmt ", 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(8000, 24); b.writeUInt32LE(8000, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write("data", 36); b.writeUInt32LE(d, 40); return b; };
const voice = async (c: Client) => { const d = wav(), { file, url } = await c.ok("POST", `/conversations/${channel}/files`, { name: "Annonce.wav", size: d.length, mime: "audio/wav" }); assert.ok((await fetch(url, { method: "PUT", body: d, headers: { "content-type": "application/octet-stream" } })).ok); await c.ok("POST", `/files/${file.id}`); return file.id as string; };

test("droits : responsables et créateur du canal, jamais en discussion à deux ni depuis un autre espace", async () => {
  assert.equal((await post(m, { body: "Coucou" })).status, 403);
  const mine = await m.ok("POST", "/conversations", { kind: "CHANNEL", name: `chantier-${Date.now()}`, visibility: "PUBLIC" }); assert.equal((await post(m, { body: "Casque obligatoire" }, mine.id)).status, 200);
  const dm = await a.ok("POST", "/conversations", { kind: "DM", memberId: ids["Moussa Traoré"] }); assert.equal((await post(a, { body: "Non" }, dm.id)).status, 403);
  const can = async (c: Client) => (await c.ok("GET", "/conversations")).filter((x: { canAnnounce: boolean }) => x.canAnnounce).map((x: { id: string }) => x.id); assert.ok((await can(a)).includes(channel)); assert.ok(!(await can(a)).includes(dm.id)); assert.deepEqual(await can(m), [mine.id]);
  const { body: x } = await post(a, { body: "Réunion lundi" }), o = await owner(); assert.equal((await o.call("POST", `/messages/${x.id}/confirm`, {})).status, 404); assert.equal((await a.call("POST", `/messages/${x.id}/confirm`, {})).status, 403); assert.equal((await a.call("PATCH", `/messages/${x.id}`, { body: "Autre texte" })).status, 403, "le texte confirmé ne change plus");
  const plain = (await a.ok("POST", `/conversations/${channel}/messages`, { clientId: randomUUID(), body: "Ordinaire" })); assert.equal(plain.announce, null); assert.equal((await m.call("POST", `/messages/${plain.id}/confirm`, {})).status, 404);
  await a.ok("DELETE", `/messages/${x.id}`); assert.equal((await m.ok("GET", "/announcements")).length, 0); assert.equal((await m.call("POST", `/messages/${x.id}/confirm`, {})).status, 404);
});
test("confirmation : une fois par personne, noms réservés, nouveaux venus non comptés", async () => {
  const { body: x } = await post(a, { body: "Fermeture vendredi à 12 h" }); assert.deepEqual(x.announce, { done: 0, total: 2, mine: false, confirmed: [], waiting: x.announce.waiting }); assert.equal(x.announce.waiting.length, 2);
  const [p] = await m.ok("GET", "/announcements"); assert.deepEqual([p.id, p.where, p.sender, p.excerpt, p.voice], [x.id, "#général", "Awa Koné", "Fermeture vendredi à 12 h", false]); assert.equal((await a.ok("GET", "/announcements")).length, 0);
  await Promise.all([1, 2, 3].map(() => m.ok("POST", `/messages/${x.id}/confirm`, {})));
  assert.deepEqual((await see(m, x.id)).announce, { done: 1, total: 2, mine: true, confirmed: null, waiting: null }); assert.deepEqual((await see(a, x.id)).announce, { done: 1, total: 2, mine: false, confirmed: [ids["Moussa Traoré"]], waiting: [ids["Naba Ouédraogo"]] });
  assert.equal((await m.ok("GET", "/announcements")).length, 0); const late = await invited(a, "Fatou Sow"); assert.equal((await late.ok("GET", "/announcements")).length, 0); assert.equal((await see(a, x.id)).announce.total, 2);
  assert.equal((await m.ok("GET", `/search?q=Fermeture`)).messages.length, 1);
});
test("à l'écran : publier, confirmer d'un bouton, puis en écoutant le vocal jusqu'au bout", async () => {
  const errors: string[] = [], open = async (c: Client, o: object): Promise<Page> => { const p = await (await browser.newContext({ locale: "fr-FR", extraHTTPHeaders: { "x-real-ip": c.ip }, ...o })).newPage(); p.setDefaultTimeout(12_000); p.on("pageerror", (e) => errors.push(e.message)); await p.goto(`${BASE}/connexion`); await p.getByLabel("Adresse e-mail").fill(c.email); await p.getByLabel("Mot de passe", { exact: true }).fill(PASSWORD); await p.getByRole("button", { name: "Se connecter" }).click(); await p.getByRole("heading", { name: /^Bonjour/ }).waitFor(); return p; };
  const [pa, pn] = await Promise.all([open(a, { viewport: { width: 1280, height: 860 } }), open(n, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, colorScheme: "dark" })]);
  await pa.goto(`${BASE}/messages/${channel}`); await pa.getByLabel("Ajouter au message").click(); await pa.getByRole("button", { name: "Faire une annonce" }).click(); await pa.getByLabel("Écrire un message").fill("Inventaire samedi à 8 h, présence de tous"); await pa.screenshot({ path: "e2e/shots/annonce-ecrire.png" }); await pa.getByLabel("Envoyer").click(); await pa.getByText("0 sur 3 ont confirmé").last().waitFor(); assert.equal(await pa.getByLabel("Annuler l'annonce").count(), 0, "un seul envoi");
  await pn.reload(); const card = pn.getByTestId("annonce").filter({ hasText: "Inventaire" }); await card.waitFor(); await pn.screenshot({ path: "e2e/shots/annonce-accueil.png" }); await card.click(); const row = pn.getByTestId("message").filter({ hasText: "Inventaire" }); await row.getByRole("button", { name: "J'ai bien reçu" }).click(); await row.getByText("Vous avez confirmé").waitFor(); assert.equal(await row.getByText("Voir qui a confirmé").count(), 0);
  const mine = pa.getByTestId("message").filter({ hasText: "Inventaire" }); await mine.getByText("1 sur 3 ont confirmé").waitFor(); await mine.getByText("Voir qui a confirmé").click(); await mine.getByText("En attente (2)").waitFor(); await mine.getByText("Naba Ouédraogo", { exact: true }).waitFor(); await pa.screenshot({ path: "e2e/shots/annonce-suivi.png" });
  const { body: v } = await post(a, { body: "", fileIds: [await voice(a)] }); const sound = pn.getByTestId("message").filter({ hasText: "Ou écoutez le message jusqu'au bout." }); await sound.waitFor(); await pn.screenshot({ path: "e2e/shots/annonce-vocal.png" }); await sound.locator("audio").evaluate((e: HTMLAudioElement) => e.play()); await sound.waitFor({ state: "detached" }); assert.equal((await see(n, v.id)).announce.mine, true); assert.equal((await n.ok("GET", "/announcements")).some((x: { id: string }) => x.id === v.id), false);
  assert.ok(await pn.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); assert.deepEqual(errors, []);
});

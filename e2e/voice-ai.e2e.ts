import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { after, before, test } from "node:test";
import { chromium, type Browser, type Page } from "playwright";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { BASE, Client, PASSWORD, invited, owner } from "./client";

/** Vocal contre un vrai stockage S3 ; synthèse contre le vrai fournisseur d'IA (GROQ_API_KEY du serveur). Contenus fictifs. */
let a: Client, m: Client, browser: Browser, general = ""; const errors: string[] = [], prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.APP_DATABASE_URL }) });
const login = async (c: Client): Promise<Page> => { const p = await (await browser.newContext({ locale: "fr-FR", viewport: { width: 1280, height: 900 }, permissions: ["microphone"] })).newPage(); p.setDefaultTimeout(15_000); p.on("pageerror", (e) => errors.push(e.message)); p.on("console", (x) => { if (x.type() === "error" && /Content Security|hydrat|CORS/i.test(x.text())) errors.push(x.text()); }); await p.goto(`${BASE}/connexion`); await p.getByLabel("Adresse e-mail").fill(c.email); await p.getByLabel("Mot de passe", { exact: true }).fill(PASSWORD); await p.getByRole("button", { name: "Se connecter" }).click(); await p.getByRole("heading", { name: /^Bonjour/ }).waitFor(); return p; };
before(async () => {
  a = await owner(); m = await invited(a, "Moussa Traoré"); general = (await a.ok("GET", "/conversations"))[0].id; mkdirSync("e2e/shots", { recursive: true });
  browser = await chromium.launch({ args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"], proxy: process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: "localhost" } : undefined });
});
after(async () => { await browser?.close(); await prisma.$disconnect(); });

test("message vocal : enregistré, envoyé, écouté par un collègue ; annulé, rien ne part", async () => {
  const [pa, pm] = await Promise.all([login(a), login(m)]); await Promise.all([pa, pm].map((p) => p.goto(`${BASE}/messages/${general}`)));
  await pa.getByLabel("Enregistrer un message vocal").click(); await pa.getByText("0:01").waitFor(); await pa.getByLabel("Annuler l'enregistrement").click(); await pa.getByLabel("Enregistrer un message vocal").waitFor();
  await pa.getByLabel("Enregistrer un message vocal").click(); await pa.getByText("0:02").waitFor(); await pa.screenshot({ path: "e2e/shots/vocal-enregistrement.png" }); await pa.getByLabel("Envoyer le message vocal").click();
  const audio = pm.locator("audio"); await audio.waitFor(); assert.equal(await audio.count(), 1);
  const played = await audio.evaluate(async (el: HTMLAudioElement) => { await el.play(); await new Promise((ok) => setTimeout(ok, 800)); return { at: el.currentTime, error: el.error?.message ?? null }; }); assert.equal(played.error, null); assert.ok(played.at > 0.2, `lecture : ${played.at}`); await pm.screenshot({ path: "e2e/shots/vocal.png" });
  assert.equal((await m.ok("GET", `/conversations/${general}/messages`)).messages.filter((x: { files: unknown[] }) => x.files.length).length, 1);
});
test("synthèse : offre, accord de l'administrateur, responsable, puis relecture et publication", async () => {
  const { id } = await a.ok("POST", "/daily", { conversationId: general, days: [1, 2, 3, 4, 5, 6, 7], dueTime: "23:59", timezone: "UTC", questions: ["Qu'ai-je accompli hier ?", "Que vais-je faire aujourd'hui ?", "Quels sont mes blocages ?"] }), day = (await a.ok("GET", `/daily/${id}`)).day;
  const sum = (c: Client) => c.call("POST", `/daily/${id}/summary`, { day });
  await Promise.all([a.ok("POST", `/daily/${id}/response`, { answers: ["Maquette de la page de paiement validée", "Préparer la démonstration de jeudi", ""] }), m.ok("POST", `/daily/${id}/response`, { answers: ["Export CSV terminé", "Tests du paiement", "J'attends les accès de test que doit m'envoyer Awa"] })]);
  assert.equal((await sum(a)).body.code, "ai_off", "offre Free"); const org = (await a.ok("GET", "/me")).org.id;
  await prisma.$transaction(async (tx) => { await tx.$executeRaw`SELECT set_config('app.tenant_id', ${org}, true)`; await tx.organization.update({ where: { id: org }, data: { plan: "BUSINESS" } }); });
  assert.equal((await sum(a)).body.code, "ai_off", "pas encore activée"); assert.equal((await m.call("PATCH", "/organization", { aiEnabled: true })).status, 403); await a.ok("PATCH", "/organization", { aiEnabled: true }); assert.equal((await sum(m)).status, 403);
  const p = await login(a); await p.goto(`${BASE}/daily`); await p.getByRole("button", { name: "Récapitulatif" }).click(); await p.getByRole("button", { name: "Proposer une synthèse" }).click(); await p.getByText("Proposition de l'IA").waitFor({ timeout: 40_000 });
  const text = await p.getByLabel(/Relisez/).inputValue(); console.log(text); assert.match(text, /Avancées[\s\S]*Moussa Traoré/); assert.equal(text.match(/accès/gi)?.length, 1); assert.doesNotMatch(text, /Personne \d/); await p.screenshot({ path: "e2e/shots/synthese.png" });
  await p.getByRole("button", { name: "Publier dans le canal" }).click(); await p.getByRole("dialog").waitFor({ state: "detached" }); assert.ok((await m.ok("GET", `/conversations/${general}/messages`)).messages.some((x: { body: string }) => x.body.startsWith("Daily du"))); assert.deepEqual(errors, []);
});
test("Daily à la voix : enregistré à l'écran, réservé au canal, remplacé puis effacé", async () => {
  const o = await owner(), [n, x] = await Promise.all([invited(o, "Issa Ba"), invited(o, "Lina Sow")]), chan = (await o.ok("POST", "/conversations", { kind: "CHANNEL", name: "equipe", visibility: "PUBLIC" })).id; await n.ok("POST", `/conversations/${chan}/members`, {});
  const { id } = await o.ok("POST", "/daily", { conversationId: chan, days: [1, 2, 3, 4, 5, 6, 7], dueTime: "23:59", timezone: "UTC", questions: ["Hier ?", "Blocages ?"] });
  const p = await login(n); await p.goto(`${BASE}/daily`); await p.getByLabel("Répondre à la voix : Blocages ?").click(); await p.getByText("0:02").waitFor(); assert.equal(await p.getByRole("button", { name: "Envoyer", exact: true }).isDisabled(), true); await p.getByLabel("Garder cette réponse vocale").click(); await p.getByLabel("Retirer la réponse vocale : Blocages ?").waitFor(); await p.screenshot({ path: "e2e/shots/daily-vocal.png" });
  await p.getByRole("button", { name: "Envoyer", exact: true }).click(); await p.getByTestId("reponse").locator("audio").waitFor(); const r = (await o.ok("GET", `/daily/${id}`)).responses[0]; assert.deepEqual(r.answers, ["", ""]); assert.equal(r.voices[0], null); const v = r.voices[1].id;
  const url = (await o.raw(`/api/v1/files/${v}?apercu`)).headers.get("location")!; assert.equal((await fetch(url)).status, 200); assert.equal((await x.raw(`/api/v1/files/${v}`)).status, 404, "canal public, mais pas membre"); assert.deepEqual((await o.ok("GET", "/files")).files, []);
  // Le vocal d'un autre, un fichier qui n'est pas du son, un doublon et un vocal déjà utilisé sont refusés.
  const put = async (c: Client, mime: string) => { const f = await c.ok("POST", `/conversations/${chan}/files`, { name: "v.m4a", size: 2, mime }); await fetch(f.url, { method: "PUT", body: "ok", headers: { "content-type": "application/octet-stream" } }); await c.ok("POST", `/files/${f.file.id}`); return f.file.id as string; };
  const [txt, own] = await Promise.all([put(o, "text/plain"), put(o, "audio/mp4")]), say = (c: Client, voices: (string | null)[]) => c.call("POST", `/daily/${id}/response`, { answers: ["", ""], voices });
  assert.deepEqual([(await say(o, [v, null])).status, (await say(o, [txt, null])).status, (await say(o, [own, own])).status, (await say(o, [own])).status, (await say(o, [null, null])).status], [409, 409, 422, 422, 422]); assert.equal((await say(o, [own, null])).status, 200);
  assert.equal((await n.call("POST", `/conversations/${chan}/messages`, { clientId: crypto.randomUUID(), body: "", fileIds: [v] })).status, 409); await n.call("DELETE", `/files/${v}`); assert.equal((await fetch(url)).status, 200);
  // Une ancienne application, qui ignore les vocaux, les conserve ; un remplacement efface l'ancien.
  await n.ok("POST", `/daily/${id}/response`, { answers: ["Démo", ""] }); assert.equal((await o.ok("GET", `/daily/${id}`)).responses.find((y: { name: string }) => y.name === "Issa Ba").voices[1].id, v);
  const next = await put(n, "audio/webm"); assert.equal((await say(n, [null, next])).status, 200); let gone = 0; for (let i = 0; i < 40 && gone !== 404; i++) { await new Promise((k) => setTimeout(k, 200)); gone = (await fetch(url)).status; } assert.equal(gone, 404); assert.equal((await o.ok("GET", `/daily/${id}`)).responses.find((y: { name: string }) => y.name === "Issa Ba").voices[1].id, next); assert.deepEqual(errors, []);
});

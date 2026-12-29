import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { mkdirSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, test } from "node:test";
import { AwsClient } from "aws4fetch";
import { AccessToken } from "livekit-server-sdk";
import { chromium, type Browser, type Page } from "playwright";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { Client, PASSWORD, invited, owner } from "./client";

/** Enregistrement : faux service de capture qui dépose de vrais fichiers dans le vrai stockage, avec les accès reçus ; vraie IA. */
const PORT = 3057, WITH = `http://localhost:${PORT}`, prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.APP_DATABASE_URL }) });
interface Job { id: string; room: string; audioOnly: boolean; key: string; s3: { accessKey: string; secret: string; endpoint: string; bucket: string; region: string }; stopped: boolean; raw: Record<string, unknown> }
const jobs: Job[] = [], mails: { to: { email: string }[]; subject: string; textContent: string }[] = []; let app: ChildProcess, browser: Browser, refuse: "video" | "all" | null = null;
const fake = createServer((q, r) => { let b = ""; q.on("data", (c) => (b += c)); q.on("end", () => {
  if (q.url === "/courrier") { mails.push(JSON.parse(b)); return r.writeHead(201).end('{"messageId":"x"}'); }
  const p = JSON.parse(b || "{}"), what = q.url!.split("/").pop(), say = (o: unknown) => r.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(o)); assert.ok(q.headers.authorization);
  if (what === "StartRoomCompositeEgress") { if (refuse === "all" || (refuse === "video" && !p.audioOnly)) return r.writeHead(429, { "content-type": "application/json" }).end('{"code":"resource_exhausted","msg":"limite"}'); const f = p.file ?? p.fileOutputs[0], j = { id: `EG_${randomUUID().slice(0, 12)}`, room: p.roomName, audioOnly: !!p.audioOnly, key: f.filepath, s3: f.s3, stopped: false, raw: p }; jobs.push(j); return say({ egressId: j.id, roomName: j.room, status: "EGRESS_STARTING" }); }
  if (what === "StopEgress") { const j = jobs.find((x) => x.id === p.egressId)!; j.stopped = true; return say({ egressId: j.id, status: "EGRESS_ENDING" }); }
  say({ items: jobs.filter((x) => x.id === p.egressId).map((j) => ({ egressId: j.id, roomName: j.room, status: "EGRESS_COMPLETE", fileResults: [{ duration: "25000000000" }] })) });
}); });
const hook = async (event: object, secret = process.env.LIVEKIT_API_SECRET!) => { const body = JSON.stringify({ id: randomUUID(), createdAt: String(Math.floor(Date.now() / 1000)), ...event }), t = new AccessToken(process.env.LIVEKIT_API_KEY!, secret); t.sha256 = createHash("sha256").update(body).digest("base64"); return (await fetch(`${WITH}/api/v1/webhooks/livekit`, { method: "POST", body, headers: { authorization: await t.toJwt(), "content-type": "application/webhook+json" } })).status; };
const store = (j: Job, method: string, body?: Buffer) => new AwsClient({ accessKeyId: j.s3.accessKey, secretAccessKey: j.s3.secret, service: "s3", region: j.s3.region }).fetch(`${j.s3.endpoint}/${j.s3.bucket}/${j.key}`, { method, body: body && new Uint8Array(body) });
const SOUND = readFileSync("e2e/fixtures/reunion.mp3"), FILM = readFileSync("e2e/fixtures/reunion.mp4");
const finish = async (j: Job, body: Buffer | null) => { if (body) assert.equal((await store(j, "PUT", body)).status, 200); return hook({ event: "egress_ended", egressInfo: { egressId: j.id, roomName: j.room, status: body ? "EGRESS_COMPLETE" : "EGRESS_FAILED", error: body ? "" : "essai", fileResults: body ? [{ filename: j.key, duration: "25000000000", size: "1" }] : [] } }); };
before(async () => {
  mkdirSync("e2e/shots", { recursive: true }); await new Promise<void>((ok) => fake.listen(0, ok));
  app = spawn("node", ["node_modules/next/dist/bin/next", "start", "-p", String(PORT)], { stdio: ["ignore", "ignore", "inherit"], env: { ...process.env, APP_URL: WITH, LIVEKIT_EGRESS_URL: `http://localhost:${(fake.address() as AddressInfo).port}`, BREVO_API_KEY: "essai", BREVO_API_URL: `http://localhost:${(fake.address() as AddressInfo).port}/courrier` } });
  browser = await chromium.launch({ args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"], proxy: process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: "localhost" } : undefined });
  for (let i = 0; i < 80; i++) { if (await fetch(`${WITH}/api/v1/health`).then((r) => r.ok, () => false)) return; await new Promise((r) => setTimeout(r, 250)); } throw new Error("second serveur absent");
});
after(async () => { app.kill(); fake.close(); await browser?.close(); await prisma.$disconnect(); });
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms)), errors: string[] = [];
const until = async <T>(fn: () => Promise<T | false | undefined | null>, what: string, ms = 40_000): Promise<T> => { for (const end = Date.now() + ms; Date.now() < end; await wait(400)) { const v = await fn(); if (v) return v; } throw new Error(`attente dépassée : ${what}`); };
const as = <T>(org: string, fn: (tx: Pick<PrismaClient, "$executeRaw" | "organization" | "recording">) => Promise<T>) => prisma.$transaction(async (tx) => { await tx.$executeRaw`SELECT set_config('app.tenant_id', ${org}, true)`; return fn(tx); });
/** Mêmes comptes, mais appels au second serveur. */
const on = (c: Client) => { const call = async (method: string, path: string, body?: unknown) => { const r = await c.raw(`${WITH}/api/v1${path}`, { method, headers: { origin: WITH, ...(body === undefined ? {} : { "content-type": "application/json" }) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }); return { status: r.status, body: await r.json().catch(() => null) }; }; return { call, raw: (p: string) => c.raw(`${WITH}/api/v1${p}`), ok: async (method: string, path: string, body?: unknown) => { const r = await call(method, path, body); assert.equal(r.status, 200, `${method} ${path} ${JSON.stringify(r.body)}`); return r.body; } }; };
async function space(plan: "FREE" | "BUSINESS" = "BUSINESS", ready = true) {
  const o = await owner(), [m, x] = await Promise.all([invited(o, "Moussa Traoré"), invited(o, "Lina Sow")]), a = on(o), org = (await a.ok("GET", "/me")).org.id as string; await as(org, (tx) => tx.organization.update({ where: { id: org }, data: { plan } }));
  if (ready) { await a.ok("PATCH", "/organization", { recordingEnabled: true }); await a.ok("PATCH", "/organization", { aiEnabled: true }); }
  return { o, m, x, a, org };
}
const meet = async (h: ReturnType<typeof on>, more = {}) => { const { meeting } = await h.ok("POST", "/meetings", { kind: "INSTANT", title: "Nouveau site", ...more }); await h.ok("POST", `/rooms/${meeting.code}`, {}); return meeting as { id: string; code: string }; };
const of = (id: string) => jobs.filter((j) => j.room.endsWith(id));

test("droits : offre, accord de l'administrateur, réunion sensible, hôte seulement, quota ; rien n'est capté sinon", async () => {
  const free = await space("FREE", false), fm = await meet(free.a); await free.a.ok("PATCH", "/organization", { recordingEnabled: true }); const start = (h: ReturnType<typeof on>, id: string) => h.call("POST", `/meetings/${id}/recordings`, { video: false, transcribe: true });
  assert.equal((await start(free.a, fm.id)).body.code, "recording_off", "offre Free");
  const { a, m, org } = await space("BUSINESS", false), id = (await a.ok("GET", "/members")).find((p: { name: string }) => p.name === "Moussa Traoré").id, r = await meet(a, { inviteeIds: [id] }), b = on(m); assert.equal((await start(a, r.id)).body.code, "recording_off", "pas activé");
  assert.equal((await b.call("PATCH", "/organization", { recordingEnabled: true })).status, 403); await a.ok("PATCH", "/organization", { recordingEnabled: true }); await b.ok("POST", `/rooms/${r.code}`, {}); assert.equal((await start(b, r.id)).status, 403); assert.equal((await b.ok("GET", `/rooms/${r.code}`)).canRecord, false); assert.equal((await a.ok("GET", `/rooms/${r.code}`)).canRecord, true);
  const secret = await meet(a, { recordable: false }); assert.equal((await start(a, secret.id)).body.code, "not_recordable"); assert.equal((await a.ok("GET", `/rooms/${secret.code}`)).canRecord, false);
  await as(org, (tx) => tx.$executeRaw`INSERT INTO usage_events (id, tenant_id, metric, quantity, provider_ref) VALUES (${randomUUID()}::uuid, ${org}::uuid, 'recording_minutes', 1200, ${randomUUID()})`); assert.equal((await start(a, r.id)).body.code, "recording_quota");
  assert.equal([fm, r, secret].flatMap((x) => of(x.id)).length, 0); assert.equal(await hook({ event: "egress_ended", egressInfo: {} }, "mauvais-secret-mauvais-secret-mauvais"), 401);
});

test("à l'écran : annonce à tous, témoin, son et vidéo, transcription, relecture, partage, action confiée, effacement", async () => {
  const { o, m, x, a, org } = await space(), ids = new Map<string, string>((await a.ok("GET", "/members")).map((p: { id: string; name: string }) => [p.name, p.id])), { meeting } = await a.ok("POST", "/meetings", { kind: "INSTANT", title: "Nouveau site", inviteeIds: [ids.get("Moussa Traoré")] }), b = on(m);
  const login = async (c: Client): Promise<Page> => { const p = await (await browser.newContext({ locale: "fr-FR", viewport: { width: 1280, height: 860 }, permissions: ["microphone", "camera"] })).newPage(); p.setDefaultTimeout(20_000); p.on("pageerror", (e) => errors.push(e.message)); p.on("console", (y) => { if (y.type() === "error" && /Content Security|hydrat/i.test(y.text())) errors.push(y.text()); }); await p.goto(`${WITH}/connexion`); await p.getByLabel("Adresse e-mail").fill(c.email); await p.getByLabel("Mot de passe", { exact: true }).fill(PASSWORD); await p.getByRole("button", { name: "Se connecter" }).click(); await p.waitForURL(`${WITH}/`); return p; };
  const [pa, pm] = await Promise.all([login(o), login(m)]); await pa.goto(`${WITH}/r/${meeting.code}`); await pa.getByRole("button", { name: /Démarrer|Rejoindre/ }).click(); await pa.getByLabel("Quitter").waitFor(); await pm.goto(`${WITH}/r/${meeting.code}`); await pm.getByRole("button", { name: "Rejoindre" }).click(); await pm.getByLabel("Quitter").waitFor(); assert.equal(await pm.getByRole("button", { name: "Enregistrer", exact: true }).count(), 0);
  await pa.getByRole("button", { name: "Enregistrer", exact: true }).click(); await pa.getByText("Vidéo et son").click(); await pa.screenshot({ path: "e2e/shots/enregistrer.png" }); await pa.getByRole("button", { name: "Prévenir et enregistrer" }).click();
  await pm.getByRole("dialog", { name: "Cette réunion est enregistrée" }).waitFor(); assert.equal(of(meeting.id).length, 0, "annoncé avant toute capture"); await pm.screenshot({ path: "e2e/shots/annonce.png" }); await pm.getByRole("button", { name: "J'ai compris" }).click();
  await until(async () => of(meeting.id).length === 2, "capture"); await pm.getByText("Enregistrement", { exact: true }).waitFor(); assert.equal(await pa.getByRole("dialog").count(), 0, "l'hôte n'est pas prévenu de son propre geste"); await pa.screenshot({ path: "e2e/shots/temoin.png" });
  const [sound, film] = [of(meeting.id).find((j) => j.audioOnly)!, of(meeting.id).find((j) => !j.audioOnly)!]; assert.ok(sound.key.startsWith(`${org}/`) && sound.key.endsWith(".mp3") && film.key.endsWith(".mp4"));
  assert.equal(await hook({ event: "participant_joined", room: { name: sound.room }, participant: { sid: "PA_e", identity: sound.id } }), 200); await hook({ event: "participant_left", room: { name: sound.room }, participant: { sid: `PA_${randomUUID()}`, identity: sound.id, joinedAt: "1" } }); assert.equal((await a.call("POST", `/meetings/${meeting.id}/recordings`, { video: false, transcribe: false })).body.code, "recording");
  await pa.getByRole("button", { name: "Arrêter l'enregistrement" }).click(); await pa.getByRole("dialog").getByRole("button", { name: "Arrêter l'enregistrement" }).click(); await until(async () => sound.stopped && film.stopped, "arrêt"); await pm.getByText("Enregistrement", { exact: true }).waitFor({ state: "detached" });
  await finish(film, FILM); assert.equal((await a.ok("GET", `/meetings/${meeting.id}/recordings`)).recordings[0].state, "PROCESSING"); await finish(sound, SOUND); await finish(sound, null); await a.ok("POST", `/meetings/${meeting.id}/control`, { action: "end" });
  const rep = async (c: ReturnType<typeof on>) => (await c.ok("GET", `/meetings/${meeting.id}/recordings`)).recordings[0], r = await until(async () => { const y = await rep(a); assert.notEqual(y.text, "FAILED"); return y.minutesState === "DRAFT" && y; }, "transcription et compte rendu", 60_000);
  console.log(JSON.stringify(r.minutes, null, 1)); const said = r.segments.map((y: { t: string }) => y.t).join(" "); assert.match(said, /15 janvier|quinze janvier/); assert.ok(r.minutes.decisions.length >= 1 && r.minutes.actions.length >= 1); const usage = await a.ok("GET", "/organization"); assert.equal(usage.recording.usage.used, 1, "compté une fois"); assert.ok(usage.storage.used >= SOUND.length + FILM.length); assert.ok(usage.minutes.used < 60, "le service de capture n'est pas compté");
  // L'application mobile reçoit une adresse signée, que son lecteur ouvre sans jeton.
  const signed = await fetch((await b.ok("GET", `/recordings/${r.id}/media?lien`)).url, { headers: { range: "bytes=0-99" } }); assert.deepEqual([signed.status, signed.headers.get("content-type")], [206, "audio/mpeg"]);
  // Le collègue reçoit la transcription, pas le brouillon ; une personne non conviée ne voit rien.
  const seen = await rep(b); assert.equal(seen.segments.length, r.segments.length); assert.deepEqual([seen.minutes, seen.canManage], [null, false]); const no = on(x); for (const p of [`/meetings/${meeting.id}/recordings`, `/recordings/${r.id}/media`, `/recordings/${r.id}/media?lien`, `/recordings/${r.id}/transcript`]) assert.equal((await no.raw(p)).status, 404, p); assert.equal((await new Client().raw(`${WITH}/api/v1/recordings/${r.id}/media`)).status, 401);
  assert.equal((await b.call("DELETE", `/recordings/${r.id}`)).status, 403); assert.equal((await b.call("POST", `/recordings/${r.id}/minutes`, { approve: true, minutes: r.minutes, actions: [] })).status, 403);
  const mail = await until(async () => mails.find((y) => y.to[0]!.email === m.email && y.subject === "Transcription prête : Nouveau site"), "e-mail au participant"); assert.ok(mail.textContent.includes(meeting.id) && !/maquette|devis/.test(mail.textContent), "un lien, jamais le contenu"); assert.equal(mails.some((y) => y.to[0]!.email === x.email), false);
  await pa.goto(`${WITH}/reunions`); await pa.getByRole("button", { name: "Passées" }).click(); await pa.getByRole("link", { name: "Enregistrement et compte rendu" }).click(); const played = await pa.locator("video").evaluate(async (el: HTMLVideoElement) => { await el.play(); await new Promise((ok) => setTimeout(ok, 1200)); return { at: el.currentTime, error: el.error?.message ?? null }; }); assert.ok(played.at > 0.2, JSON.stringify(played));
  await pa.getByLabel("Actions", { exact: true }).first().fill("Envoyer le devis au client"); await pa.getByLabel("Confier « Envoyer le devis au client » à").selectOption({ label: "Moussa Traoré" }); await pa.screenshot({ path: "e2e/shots/relecture.png", fullPage: true }); await pa.getByRole("button", { name: "Valider et partager" }).click(); await pa.getByText("Actions confiées").waitFor(); await pa.screenshot({ path: "e2e/shots/compte-rendu.png", fullPage: true });
  assert.ok((await rep(b)).minutes.decisions.length); const task = (await b.ok("GET", "/actions"))[0]; assert.deepEqual([task.title, task.channel], ["Envoyer le devis au client", "Nouveau site"]); await b.ok("PATCH", `/actions/${task.id}`, { status: "DONE" }); assert.equal((await b.call("DELETE", `/actions/${task.id}`)).status, 403); assert.equal((await no.call("PATCH", `/actions/${task.id}`, { status: "TODO" })).status, 404);
  const txt = await b.raw(`/recordings/${r.id}/transcript`); assert.match(txt.headers.get("content-disposition")!, /attachment.*\.txt/); assert.match(await txt.text(), /\[0:0\d\]/); await pm.setViewportSize({ width: 390, height: 800 }); await pm.goto(`${WITH}/reunions/${meeting.id}`); await pm.getByText("Compte rendu", { exact: true }).waitFor(); assert.equal(await pm.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true); await pm.screenshot({ path: "e2e/shots/compte-rendu-mobile.png", fullPage: true });
  await a.ok("DELETE", `/recordings/${r.id}`); assert.equal((await a.ok("GET", `/meetings/${meeting.id}/recordings`)).recordings.length, 0); for (const j of [sound, film]) assert.equal((await store(j, "HEAD")).status, 404, "effacé du stockage"); assert.deepEqual(errors, []);
});

test("annulé pendant l'annonce, fin de réunion, vidéo refusée, échec, fin jamais annoncée, espace supprimé", async () => {
  const { o, a, org } = await space(), start = (id: string, video = false, transcribe = false) => a.call("POST", `/meetings/${id}/recordings`, { video, transcribe }), rep = async (id: string) => (await a.ok("GET", `/meetings/${id}/recordings`)).recordings;
  const [r1, r2, r3] = await Promise.all([meet(a), meet(a), meet(a)]);
  const p1 = start(r1.id); await wait(1500); await a.ok("DELETE", `/meetings/${r1.id}/recordings`); assert.deepEqual((await p1).body.started, false); assert.equal(of(r1.id).length, 0); assert.deepEqual(await rep(r1.id), []);
  refuse = "all"; assert.equal((await start(r1.id)).status, 503); assert.deepEqual(await rep(r1.id), []); refuse = "video"; const only = await start(r3.id, true); refuse = null; assert.deepEqual(only.body, { started: true, missing: "video" });
  assert.equal((await start(r2.id)).body.started, true); await a.ok("POST", `/meetings/${r2.id}/control`, { action: "end" }); assert.equal((await rep(r2.id))[0].state, "PROCESSING"); assert.equal((await a.call("DELETE", "/organization", { name: "Atelier Sahel", password: PASSWORD })).body.code, "recording", "espace gardé tant qu'un fichier peut arriver");
  await finish(of(r2.id)[0]!, null); assert.equal((await rep(r2.id))[0].state, "FAILED");
  // Son seul malgré la vidéo refusée ; aucun événement de fin : le serveur relit l'état auprès du service.
  const j = of(r3.id)[0]!; await store(j, "PUT", SOUND); await a.ok("DELETE", `/meetings/${r3.id}/recordings`); await as(org, (tx) => tx.$executeRaw`UPDATE recordings SET checked_at = now() - interval '5 minutes' WHERE audio_egress = ${j.id}`);
  const back = await until(async () => { const y = (await rep(r3.id))[0]; return y.state === "READY" && y; }, "reprise", 75_000); assert.deepEqual([back.videoFailed, back.text, back.size], [true, "NONE", SOUND.length]);
  // Après la durée choisie : son et transcription effacés, compte rendu validé gardé. L'autre serveur n'a pas encore fait le ménage de cet espace.
  await start(r1.id); const old = of(r1.id)[0]!; await finish(old, SOUND); await as(org, (tx) => tx.$executeRaw`UPDATE recordings SET created_at = now() - interval '31 days', minutes_state = 'APPROVED', text_state = 'DONE', segments = '[{"s":0,"e":1,"t":"x"}]', minutes = '{"summary":[{"text":"Gardé","at":0}],"decisions":[],"questions":[],"actions":[]}' WHERE audio_egress = ${old.id}`);
  await o.ok("GET", "/me"); const kept = await until(async () => { const y = (await rep(r1.id))[0]; return y.state === "EXPIRED" && y; }, "expiration"); assert.deepEqual([kept.segments, kept.minutes.summary[0].text, kept.size], [[], "Gardé", 0]); assert.equal((await store(old, "HEAD")).status, 404); assert.equal((await rep(r3.id))[0].state, "READY");
  await a.ok("DELETE", "/organization", { name: "Atelier Sahel", password: PASSWORD }); assert.equal((await store(j, "HEAD")).status, 404, "espace supprimé : fichier effacé");
});

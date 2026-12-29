import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { after, before, test } from "node:test";
import { chromium, type Browser, type Page } from "playwright";
import { BASE, Client, PASSWORD, invited, owner } from "./client";

/** Lien d'invitation à partager et économie de données. */
let a: Client, m: Client, foreign: Client, browser: Browser; const errors: string[] = []; mkdirSync("e2e/shots", { recursive: true });
const token = (url: string) => url.split("/").at(-1)!, mail = () => `lien-${randomUUID()}@exemple.test`;
before(async () => { a = await owner("Awa Koné", "Atelier Sahel"); [m, foreign] = [await invited(a, "Moussa Traoré"), await owner("Paul", "Autre")]; browser = await chromium.launch({ args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] }); });
after(() => browser?.close());
async function page(c: Client | null, opts: object = {}) { const x = await browser.newContext({ locale: "fr-FR", permissions: ["microphone", "camera"], viewport: { width: 1280, height: 860 }, ...opts }), p = await x.newPage(); p.setDefaultTimeout(15_000); p.on("pageerror", (e) => errors.push(e.message)); if (c) await login(p, c.email); return p; }
async function login(p: Page, email: string) { await p.goto(`${BASE}/connexion`); await p.getByLabel("Adresse e-mail").fill(email); await p.getByLabel("Mot de passe", { exact: true }).fill(PASSWORD); await p.getByRole("button", { name: "Se connecter" }).click(); await p.getByRole("heading", { name: /^Bonjour/ }).waitFor(); }
const join = (c: Client, t: string, p: object = {}) => c.call("POST", "/invitations/join", { token: t, ...p });

test("lien : réservé aux administrateurs, entrée comme simple membre, renouvelé, retiré, jamais pour une personne exclue", async () => {
  for (const v of ["GET", "POST", "DELETE"]) assert.equal((await m.call(v, "/invitations/link", v === "POST" ? {} : undefined)).status, 403);
  assert.equal((await a.ok("GET", "/invitations/link")).link, null); const one = (await a.ok("POST", "/invitations/link", {})).link; assert.equal((await foreign.ok("GET", "/invitations/link")).link, null);
  const lina = new Client(), email = mail(), who = { name: "Lina Sow", email, password: PASSWORD }; assert.equal((await join(new Client(), "x".repeat(43), who)).status, 410); assert.equal((await join(new Client(), token(one.url), { ...who, password: "court" })).status, 422);
  assert.equal((await join(lina, token(one.url), { ...who, role: "ADMIN" })).status, 200); const me = await lina.ok("GET", "/me"); assert.deepEqual([me.role, me.org.name, me.user.emailVerified], ["MEMBER", "Atelier Sahel", false]);
  assert.equal((await join(new Client(), token(one.url), who)).status, 409); assert.equal((await join(lina, token(one.url))).status, 200); assert.equal((await a.ok("GET", "/invitations/link")).link.uses, 1);
  assert.equal((await join(foreign, token(one.url))).status, 200); assert.equal((await foreign.ok("GET", "/me")).org.name, "Atelier Sahel");
  const two = (await a.ok("POST", "/invitations/link", {})).link; assert.notEqual(two.url, one.url); assert.equal((await join(new Client(), token(one.url), { ...who, email: mail() })).status, 410);
  // Exclure quelqu'un retire le lien ; un nouveau lien ne le laisse pas revenir.
  await a.ok("DELETE", `/members/${me.membershipId}`); assert.equal((await a.ok("GET", "/invitations/link")).link, null); const three = (await a.ok("POST", "/invitations/link", {})).link;
  const back = new Client(); await back.call("POST", "/auth/login", { email, password: PASSWORD }); assert.notEqual((await join(back, token(three.url))).status, 200); assert.equal((await a.ok("GET", "/members")).some((p: { email: string }) => p.email === email), false);
  await a.ok("DELETE", "/invitations/link"); assert.equal((await join(new Client(), token(three.url), { ...who, email: mail() })).status, 410);
});

test("à l'écran : partager sur WhatsApp, puis rejoindre depuis un téléphone", async () => {
  const p = await page(a); await p.goto(`${BASE}/contacts`); await p.getByRole("button", { name: "Inviter", exact: true }).click(); await p.getByRole("button", { name: "Créer le lien" }).click(); const wa = p.getByRole("link", { name: "Partager sur WhatsApp" }), href = new URL((await wa.getAttribute("href"))!); const url = await p.getByRole("textbox", { name: "Lien pour toute l'équipe" }).inputValue();
  assert.equal(href.host, "wa.me"); assert.equal(href.searchParams.get("text"), `Rejoignez l'équipe Atelier Sahel sur Jigi :\n${url}`); await p.waitForTimeout(300); await p.screenshot({ path: "e2e/shots/lien-equipe.png" });
  const html = await (await fetch(`${BASE}/rejoindre/${token(url)}`)).text(); assert.match(html, /property="og:title" content="Rejoindre Atelier Sahel sur Jigi"/);
  const q = await page(null, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }); await q.goto(`${BASE}/rejoindre/${token(url)}`); assert.ok(await q.evaluate(() => [...document.querySelectorAll("svg [fill^='url(']")].every((x) => x.closest("svg")!.contains(document.getElementById(x.getAttribute("fill")!.slice(5, -1))))), "dégradé propre à chaque logo"); await q.getByLabel("Votre nom").fill("Issa Barry"); await q.getByLabel("Adresse e-mail").fill(mail()); await q.getByLabel(/^Mot de passe/).fill(PASSWORD); await q.screenshot({ path: "e2e/shots/rejoindre-mobile.png" }); await q.getByRole("button", { name: "Créer mon compte et rejoindre" }).click(); await q.getByRole("heading", { name: /^Bonjour/ }).waitFor();
  assert.ok((await a.ok("GET", "/members")).some((x: { name: string }) => x.name === "Issa Barry")); await q.goto(`${BASE}/rejoindre/${token(url)}`); await q.getByText("Vous êtes connecté avec").waitFor(); assert.ok(await q.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
});

test("photos allégées avant l'envoi, original au choix, images au toucher avec l'économiseur", async () => {
  const general = (await a.ok("GET", "/conversations")).find((c: { kind: string }) => c.kind === "CHANNEL").id, p = await page(a); await p.goto(`${BASE}/messages/${general}`);
  // Photo bruitée de 3000 × 2000 : plusieurs mégaoctets, comme un téléphone.
  const b64 = await p.evaluate(async () => { const c = document.createElement("canvas"); c.width = 3000; c.height = 2000; const x = c.getContext("2d")!, d = x.createImageData(3000, 2000); for (let i = 0; i < d.data.length; i += 4) { const n = (Math.random() * 50) | 0; d.data[i] = 90 + n; d.data[i + 1] = 120 + n; d.data[i + 2] = 160 + n; d.data[i + 3] = 255; } x.putImageData(d, 0, 0); return c.toDataURL("image/jpeg", 0.95).split(",")[1]!; }), photo = { name: "chantier.jpg", mimeType: "image/jpeg", buffer: Buffer.from(b64, "base64") }; assert.ok(photo.buffer.length > 2_000_000);
  const input = p.getByLabel("Fichiers à joindre"); await input.setInputFiles([photo]); await p.getByText(/^Allégée :/).waitFor(); await p.screenshot({ path: "e2e/shots/photo-allegee.png" }); await p.getByRole("button", { name: "Envoyer", exact: true }).click(); await p.getByRole("img", { name: "chantier.jpg" }).waitFor();
  const files = async () => (await a.ok("GET", `/conversations/${general}/messages`)).messages.flatMap((x: { files: { size: number; mime: string }[] }) => x.files); const [light] = await files(); assert.ok(light.size < photo.buffer.length / 2, `${light.size}`);
  await input.setInputFiles([photo]); await p.getByText(/^Allégée :/).waitFor(); await p.getByRole("button", { name: "Original" }).click(); await p.getByText(/^Allégée :/).waitFor({ state: "detached" }); await p.waitForFunction(() => !/Envoi…/.test(document.body.innerText)); await p.getByRole("button", { name: "Envoyer", exact: true }).click(); await p.getByRole("img", { name: "chantier.jpg" }).nth(1).waitFor(); assert.equal((await files())[1].size, photo.buffer.length);
  await p.goto(`${BASE}/parametres`); await p.getByLabel(/^Économiseur de données/).check(); await p.locator("#donnees").screenshot({ path: "e2e/shots/donnees.png" }); const loaded: string[] = []; p.on("request", (r) => { if (r.url().includes("?apercu")) loaded.push(r.url()); }); await p.goto(`${BASE}/messages/${general}`); const show = p.getByRole("button", { name: "Afficher chantier.jpg" }); await show.first().waitFor(); assert.equal(await show.count(), 2); assert.deepEqual(loaded, []); await show.first().click(); await p.getByRole("img", { name: "chantier.jpg" }).waitFor();
});

test("réunion : Lite par défaut avec l'économiseur, plafond qui coupe la vidéo, consommation comptée", async () => {
  const { meeting } = await a.ok("POST", "/meetings", { kind: "INSTANT", inviteeIds: [(await m.ok("GET", "/me")).membershipId] }), p = await page(a), q = await page(m); await p.evaluate(() => localStorage.setItem("jigi-donnees", JSON.stringify({ on: false, cap: 0.4 }))); await q.evaluate(() => localStorage.setItem("jigi-donnees", JSON.stringify({ on: true })));
  await p.goto(`${BASE}/r/${meeting.code}`); await p.getByRole("button", { name: /^(Démarrer|Rejoindre)$/ }).click(); await q.goto(`${BASE}/r/${meeting.code}`); assert.equal(await q.getByLabel(/^Jigi Lite/).isChecked(), true); await q.getByRole("button", { name: /^(Démarrer|Rejoindre)$/ }).click();
  await p.getByText("Plafond de 0.4 Mo atteint").waitFor({ timeout: 45_000 }); await q.locator('[data-name="Awa Koné"][data-video=off]').waitFor(); assert.equal(await p.getByLabel("Couper le micro").count(), 1); await p.getByRole("button", { name: /Participants/ }).first().click(); const wa = await p.getByRole("link", { name: "Partager sur WhatsApp" }).getAttribute("href"); assert.ok(decodeURIComponent(wa!).endsWith(`/r/${meeting.code}`));
  assert.ok((await p.evaluate(() => JSON.parse(localStorage.getItem("jigi-donnees-mois")!).mb)) >= 0.4); await p.getByLabel("Quitter").click(); await p.getByRole("button", { name: "Terminer pour tout le monde" }).click(); await p.getByText("Données utilisées dans cette réunion").waitFor(); assert.deepEqual(errors, []);
});

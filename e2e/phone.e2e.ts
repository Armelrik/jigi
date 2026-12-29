/** Connexion par numéro de téléphone : avec et sans SMS. */
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { randomInt } from "node:crypto";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, test } from "node:test";
import { chromium, type Browser } from "playwright";
import { BASE, Client, PASSWORD, owner } from "./client";

const PORT = 3059, WITH = `http://localhost:${PORT}`, NEXT = "Nouveau-Jigi-2027", sms: { recipient: string; content: string; sender: string }[] = [];
const digits = () => `7${String(randomInt(10_000_000)).padStart(7, "0")}`, token = (u: string) => u.split("/").at(-1)!;
const fake = createServer((q, r) => { let b = ""; q.on("data", (d) => (b += d)); q.on("end", () => { if (q.url === "/sms") sms.push(JSON.parse(b)); r.writeHead(201, { "content-type": "application/json" }).end("{}"); }); });
let app: ChildProcess, browser: Browser;
before(async () => {
  await new Promise<void>((ok) => fake.listen(0, ok)); const at = `http://localhost:${(fake.address() as AddressInfo).port}`;
  app = spawn("node", ["node_modules/next/dist/bin/next", "start", "-p", String(PORT)], { stdio: "ignore", env: { ...process.env, APP_URL: WITH, BREVO_API_KEY: "essai", BREVO_API_URL: `${at}/mail`, BREVO_SMS_URL: `${at}/sms`, SMS_SENDER: "Jigi", NO_PROXY: "localhost", no_proxy: "localhost" } });
  for (let i = 0; i < 80; i++) { if (await fetch(`${WITH}/connexion`).then((r) => r.ok, () => false)) break; await new Promise((r) => setTimeout(r, 250)); }
  browser = await chromium.launch();
});
after(async () => { app?.kill(); fake.close(); await browser?.close(); });
/** Même client, sur le serveur qui envoie des SMS. */
class Sms extends Client { override raw(path: string, init: RequestInit = {}) { return super.raw(WITH + path, { ...init, headers: { ...(init.headers as Record<string, string>), origin: WITH } }); } }
const code = async (to: string, n: number) => { for (let i = 0; i < 40; i++) { const all = sms.filter((m) => m.recipient === to); if (all.length >= n) return /\d{6}/.exec(all[n - 1]!.content)![0]; await new Promise((r) => setTimeout(r, 100)); } throw new Error("aucun SMS"); };

test("sans SMS : rejoindre par le lien avec un numéro, se connecter, dépannage par l'administrateur", async () => {
  const a = await owner(), b = await owner(), { link } = await a.ok("POST", "/invitations/link", {}), n = digits(), phone = `+226${n}`, m = new Client();
  await m.ok("POST", "/invitations/join", { token: token(link.url), name: "Issa Traoré", login: phone, password: PASSWORD });
  const me = await m.ok("GET", "/me"); assert.deepEqual([me.user.email, me.user.phone, me.user.phoneVerified, me.smsEnabled], [null, phone, false, false]);
  assert.equal((await new Client().call("POST", "/invitations/join", { token: token(link.url), name: "Autre", login: `226${n}`.replace(/^/, "+"), password: PASSWORD })).body.code, "phone_taken");
  assert.equal((await new Client().call("POST", "/invitations/join", { token: token(link.url), name: "Autre", login: "+226 12", password: PASSWORD })).status, 422);
  // Le numéro n'est montré qu'à ceux qui gèrent les membres.
  const people = async (c: Client) => (await c.ok("GET", "/members")).find((p: { name: string }) => p.name === "Issa Traoré");
  const issa = await people(a); assert.equal(issa.phone, phone); const c = new Client(); await c.ok("POST", "/invitations/join", { token: token(link.url), name: "Fatou Sow", login: `+221771${String(randomInt(1_000_000)).padStart(6, "0")}`, password: PASSWORD }); assert.equal((await people(c)).phone, null);
  const login = (v: string, password: string) => { const x = new Client(); return x.call("POST", "/auth/login", { login: v, password }).then((r) => r.status); };
  assert.deepEqual([await login(phone, PASSWORD), await login(`+226 ${n}`, PASSWORD), await login(phone, "faux"), await login(`+226${digits()}`, PASSWORD)], [200, 200, 401, 401]);
  // Ni compte seul ni code sans SMS, et la réponse est la même pour un numéro inconnu.
  assert.equal((await new Client().call("POST", "/auth/signup", { name: "Xavier", organization: "Zone", login: `+226${digits()}`, password: PASSWORD })).status, 503);
  assert.deepEqual([(await new Client().call("POST", "/auth/forgot", { login: phone })).status, (await new Client().call("POST", "/auth/forgot", { login: `+226${digits()}` })).status], [503, 503]);
  // Lien remis par l'administrateur.
  assert.equal((await c.call("POST", `/members/${issa.id}/password`, {})).status, 403); assert.equal((await b.call("POST", `/members/${issa.id}/password`, {})).status, 404);
  const first = (await a.ok("POST", `/members/${issa.id}/password`, {})).url, { url } = await a.ok("POST", `/members/${issa.id}/password`, {}), reset = (u: string) => new Client().call("POST", "/auth/reset", { token: token(u), password: NEXT }).then((r) => r.status);
  assert.deepEqual([await reset(first), await reset(url), await reset(url)], [410, 200, 410]); assert.equal((await m.call("GET", "/me")).status, 401, "anciennes sessions fermées"); assert.deepEqual([await login(phone, PASSWORD), await login(phone, NEXT)], [401, 200]);
  // Un compte qui rejoint un autre espace échappe au premier, y compris pour un lien déjà créé.
  const late = (await a.ok("POST", `/members/${issa.id}/password`, {})).url; await m.ok("POST", "/auth/login", { login: phone, password: NEXT }); const other = (await b.ok("POST", "/invitations/link", {})).link.url; await m.ok("POST", "/invitations/join", { token: token(other) });
  assert.equal(await reset(late), 410); assert.equal((await a.call("POST", `/members/${issa.id}/password`, {})).body.code, "shared");
});
test("ajouter un numéro à un compte existant, et une adresse à un compte sans e-mail", async () => {
  const a = await owner(), phone = `+226${digits()}`, put = (c: Client, b: object) => c.call("PUT", "/me/contact", b).then((r) => r.body?.code ?? r.status);
  assert.equal(await put(a, { phone, password: "faux" }), "credentials"); assert.equal(await put(a, { phone: "12", password: PASSWORD }), "phone"); assert.equal(await put(a, { phone: a.email, password: PASSWORD }), "invalid"); assert.equal(await put(a, { email: "x@exemple.test", password: PASSWORD }), "email_set"); assert.equal(await put(a, { phone, password: PASSWORD }), 200);
  const o = await owner(); assert.equal(await put(o, { phone, password: PASSWORD }), "phone_taken");
  const x = new Client(); await x.ok("POST", "/auth/login", { login: phone, password: PASSWORD }); assert.equal((await x.ok("GET", "/me")).user.email, a.email);
  assert.equal(await put(a, { phone: null, password: PASSWORD }), 200); assert.equal((await new Client().call("POST", "/auth/login", { login: phone, password: PASSWORD })).status, 401);
  const m = new Client(), { link } = await a.ok("POST", "/invitations/link", {}); await m.ok("POST", "/invitations/join", { token: token(link.url), name: "Issa", login: phone, password: PASSWORD });
  assert.equal(await put(m, { phone: null, password: PASSWORD }), "last"); assert.equal(await put(m, { email: o.email, password: PASSWORD }), "email_taken"); assert.equal(await put(m, { email: `i-${phone.slice(1)}@exemple.test`, password: PASSWORD }), 200); assert.equal(await put(m, { phone: null, password: PASSWORD }), 200);
  // Réunion avec une personne sans e-mail : elle est invitée, aucun envoi n'échoue.
  const s = new Client(); await s.ok("POST", "/invitations/join", { token: token(link.url), name: "Sans mail", login: `+226${digits()}`, password: PASSWORD }); const id = (await s.ok("GET", "/me")).membershipId;
  await a.ok("POST", "/meetings", { kind: "SCHEDULED", title: "Point", startAt: new Date(Date.now() + 864e5).toISOString(), durationMin: 30, inviteeIds: [id] }); assert.equal((await s.ok("GET", "/meetings")).length, 1);
  await s.ok("DELETE", "/me/account", { password: PASSWORD });
});
test("avec SMS : créer un espace avec un numéro, le confirmer, retrouver son mot de passe", async () => {
  const n = digits(), phone = `+226${n}`, to = phone.slice(1), a = new Sms();
  await a.ok("POST", "/auth/signup", { name: "Awa Koné", organization: "Atelier", login: phone, password: PASSWORD }); const first = await code(to, 1);
  assert.equal(sms.find((m) => m.recipient === to)!.sender, "Jigi"); assert.equal((await a.call("POST", "/invitations/link", {})).body.code, "unverified");
  assert.equal((await a.call("PATCH", "/me/phone", { code: first === "000000" ? "000001" : "000000" })).status, 422); await a.ok("PATCH", "/me/phone", { code: first }); assert.equal((await a.call("PATCH", "/me/phone", { code: first })).status, 422, "un code ne sert qu'une fois");
  assert.equal((await a.ok("GET", "/me")).user.phoneVerified, true); await a.ok("POST", "/invitations/link", {});
  const unknown = `+226${digits()}`; assert.deepEqual((await new Sms().ok("POST", "/auth/forgot", { login: unknown })), { channel: "sms", phone: unknown }); assert.deepEqual(await new Sms().ok("POST", "/auth/forgot", { login: phone }), { channel: "sms", phone });
  const second = await code(to, 2), reset = (p: string, c: string) => new Sms().call("POST", "/auth/reset", { phone: p, code: c, password: NEXT }).then((r) => r.status); assert.equal(sms.some((m) => m.recipient === unknown.slice(1)), false);
  assert.deepEqual([await reset(unknown, second), await reset(phone, second), await reset(phone, second)], [422, 200, 422]); assert.equal((await new Sms().call("POST", "/auth/login", { login: phone, password: NEXT })).status, 200);
  // Trois SMS par heure et par numéro ; pays non servi refusé ; cinq essais de code.
  assert.equal((await new Sms().call("POST", "/auth/forgot", { login: phone })).status, 200); assert.equal((await new Sms().call("POST", "/auth/forgot", { login: phone })).status, 429);
  assert.equal((await new Sms().call("POST", "/auth/forgot", { login: "+4915112345678" })).body.code, "sms_country");
  const p2 = `+226${digits()}`; for (let i = 0; i < 5; i++) assert.equal(await reset(p2, "123456"), 422); assert.equal(await reset(p2, "123456"), 429);
});
test("dans le navigateur, sur téléphone", async () => {
  const a = await owner(), { link } = await a.ok("POST", "/invitations/link", {}), n = digits(), errors: string[] = [];
  const x = await browser.newContext({ locale: "fr-FR", timezoneId: "Africa/Ouagadougou", viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, extraHTTPHeaders: { "x-real-ip": new Client().ip } }), p = await x.newPage(); p.setDefaultTimeout(12_000); p.on("pageerror", (e) => errors.push(e.message));
  const wide = () => p.evaluate(() => document.documentElement.scrollWidth > innerWidth);
  await p.goto(link.url.replace(/^https?:\/\/[^/]+/, BASE)); await p.getByLabel(/nom/i).first().fill("Issa Traoré"); await p.getByLabel(/^Adresse e-mail ou numéro/).fill(n.replace(/(..)/g, "$1 ").trim()); assert.equal(await p.getByLabel("Pays").inputValue(), "BF"); assert.equal(await wide(), false); await p.screenshot({ path: "e2e/shots/numero-rejoindre.png" });
  await p.locator("input[name=password]").fill(PASSWORD); await p.locator("form button.btn-primary").click(); await p.waitForURL((u) => !u.pathname.startsWith("/rejoindre"));
  await p.goto(`${BASE}/parametres`); await p.getByRole("heading", { name: "Connexion", exact: true }).scrollIntoViewIfNeeded(); await p.getByText(`+226 ${n.replace(/(..)/g, "$1 ").trim()}`).first().waitFor(); assert.equal(await wide(), false); await p.screenshot({ path: "e2e/shots/numero-parametres.png" });
  await x.clearCookies(); await p.goto(`${BASE}/connexion`); await p.getByLabel(/^Adresse e-mail ou numéro/).fill(n); await p.screenshot({ path: "e2e/shots/numero-connexion.png" }); await p.getByLabel("Mot de passe", { exact: true }).fill(PASSWORD); await p.getByRole("button", { name: "Se connecter" }).click(); await p.waitForURL((u) => u.pathname !== "/connexion");
  // L'administrateur crée le lien de dépannage.
  const y = await browser.newContext({ locale: "fr-FR", viewport: { width: 1280, height: 860 }, extraHTTPHeaders: { "x-real-ip": new Client().ip } }), q = await y.newPage(); q.setDefaultTimeout(12_000);
  await q.goto(`${BASE}/connexion`); await q.getByLabel("Adresse e-mail").fill(a.email); await q.getByLabel("Mot de passe", { exact: true }).fill(PASSWORD); await q.getByRole("button", { name: "Se connecter" }).click(); await q.waitForURL((u) => u.pathname !== "/connexion");
  await q.goto(`${BASE}/contacts`); await q.getByRole("button", { name: "Gérer Issa Traoré" }).click(); await q.getByRole("button", { name: "Mot de passe oublié : créer un lien" }).click(); const url = await q.getByLabel("Lien de nouveau mot de passe").inputValue(); assert.match(url, /\/reinitialiser\/[\w-]{43}$/); await q.screenshot({ path: "e2e/shots/numero-lien.png" });
  await x.clearCookies(); await p.goto(url.replace(/^https?:\/\/[^/]+/, BASE)); await p.locator("input[type=password]").first().fill(NEXT); await p.locator("form button.btn-primary").click(); await p.waitForURL(/connexion/);
  // Code par SMS à l'écran.
  const phone = `+226${digits()}`; await new Sms().ok("POST", "/auth/signup", { name: "Awa", organization: "Atelier", login: phone, password: PASSWORD });
  await p.goto(`${WITH}/mot-de-passe-oublie`); await p.getByLabel(/^Adresse e-mail ou numéro/).fill(phone.slice(4)); await p.getByRole("button", { name: "Continuer" }).click(); const c = await code(phone.slice(1), 2); await p.getByLabel("Code reçu par SMS").fill(c); await p.getByLabel("Nouveau mot de passe").fill(NEXT); await p.screenshot({ path: "e2e/shots/numero-code.png" }); await p.getByRole("button", { name: "Enregistrer" }).click(); await p.waitForURL(/connexion/);
  assert.deepEqual(errors, []);
});

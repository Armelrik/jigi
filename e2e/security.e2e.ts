import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { after, before, test } from "node:test";
import { chromium, type Browser } from "playwright";
import { stepAt, totp } from "../src/server/totp";
import { BASE, Client, PASSWORD, invited, owner } from "./client";

let a: Client, m: Client, browser: Browser; const NEXT = "Nouveau-Secret-2027";
const login = async (email: string, password: string, code?: string) => { const c = new Client(); c.email = email; const r = await c.call("POST", "/auth/login", { email, password, code }); return { c, status: r.status, code: r.body?.code as string | undefined }; };
before(async () => { a = await owner(); m = await invited(a, "Moussa Traoré"); browser = await chromium.launch(); mkdirSync("e2e/shots", { recursive: true }); });
after(async () => { await browser?.close(); });

test("mot de passe : l'ancien est exigé, les autres appareils sont déconnectés", async () => {
  const other = (await login(a.email, PASSWORD)).c; assert.equal((await a.ok("GET", "/me/security")).sessions.length, 2);
  assert.equal((await a.call("POST", "/me/security/password", { current: "faux", password: NEXT })).status, 422); assert.equal((await a.call("POST", "/me/security/password", { current: PASSWORD, password: "court" })).status, 422); assert.equal((await other.call("GET", "/me")).status, 200);
  await a.ok("POST", "/me/security/password", { current: PASSWORD, password: NEXT }); assert.equal((await other.call("GET", "/me")).status, 401); assert.equal((await a.call("GET", "/me")).status, 200); assert.equal((await login(a.email, PASSWORD)).status, 401); assert.equal((await login(a.email, NEXT)).status, 200);
});
test("appareils : on ferme les siens, jamais ceux d'un autre", async () => {
  const mine = await a.ok("GET", "/me/security"), other = mine.sessions.find((x: { current: boolean }) => !x.current).id; await m.ok("DELETE", "/me/security/sessions", { id: other }); assert.equal((await a.ok("GET", "/me/security")).sessions.length, mine.sessions.length);
  await a.ok("DELETE", "/me/security/sessions", { id: other }); assert.equal((await a.ok("GET", "/me/security")).sessions.length, mine.sessions.length - 1);
});
test("double authentification : activation, connexion, rejeu, secours, désactivation", async () => {
  assert.equal((await a.call("POST", "/me/security/mfa", { password: "faux" })).status, 422); const { secret } = await a.ok("POST", "/me/security/mfa", { password: NEXT });
  assert.equal((await login(a.email, NEXT)).status, 200, "pas encore active"); assert.equal((await a.call("PATCH", "/me/security/mfa", { code: "000000" })).status, 422);
  const s = stepAt(), { recoveryCodes } = await a.ok("PATCH", "/me/security/mfa", { code: totp(secret, s - 1) }); assert.equal(recoveryCodes.length, 8);
  assert.equal((await login(a.email, NEXT)).code, "mfa_required"); assert.equal((await login(a.email, "faux")).code, "credentials"); assert.equal((await login(a.email, NEXT, totp(secret, s - 1))).code, "mfa_invalid", "code d'activation rejoué");
  const race = await Promise.all([1, 2, 3].map(() => login(a.email, NEXT, totp(secret, s)))); assert.deepEqual(race.map((r) => r.status).sort(), [200, 401, 401], "un code ne sert qu'une fois");
  const rec = await Promise.all([1, 2].map(() => login(a.email, NEXT, recoveryCodes[0]))); assert.deepEqual(rec.map((r) => r.status).sort(), [200, 401]); assert.equal((await a.ok("GET", "/me/security")).recoveryLeft, 7);
  assert.equal((await a.call("DELETE", "/me/security/mfa", { password: NEXT, code: "000000" })).status, 422); await a.ok("DELETE", "/me/security/mfa", { password: NEXT, code: recoveryCodes[1].toUpperCase() }); assert.equal((await login(a.email, NEXT)).status, 200);
});
test("à l'écran : activer, puis se connecter avec le code", async () => {
  const p = await (await browser.newContext({ locale: "fr-FR", viewport: { width: 1280, height: 900 } })).newPage(), errors: string[] = []; p.setDefaultTimeout(10_000); p.on("pageerror", (e) => errors.push(e.message)); p.on("console", (x) => { if (x.type() === "error" && /Content Security|hydrat/i.test(x.text())) errors.push(x.text()); });
  const fill = async () => { await p.goto(`${BASE}/connexion`); await p.getByLabel("Adresse e-mail").fill(m.email); await p.getByLabel("Mot de passe", { exact: true }).fill(PASSWORD); await p.getByRole("button", { name: "Se connecter" }).click(); };
  await fill(); await p.getByRole("heading", { name: /^Bonjour/ }).waitFor(); await p.goto(`${BASE}/parametres`); await p.getByRole("button", { name: "Activer", exact: true }).first().click(); await p.getByLabel("Mot de passe actuel").fill(PASSWORD); await p.getByRole("button", { name: "Continuer" }).click();
  const secret = await p.getByTestId("cle").innerText(), s = stepAt(); await p.waitForTimeout(200); await p.screenshot({ path: "e2e/shots/mfa.png" }); await p.getByLabel(/Code à 6 chiffres/).fill(totp(secret, s)); await p.getByRole("dialog").getByRole("button", { name: "Activer" }).click();
  await p.getByTestId("secours").waitFor(); assert.equal(await p.getByTestId("secours").locator("li").count(), 8); await p.getByRole("button", { name: "Je les ai notés" }).click(); await p.getByText("8 codes de secours restants").waitFor(); await p.getByTestId("appareil").first().scrollIntoViewIfNeeded(); await p.screenshot({ path: "e2e/shots/securite.png" });
  await p.context().clearCookies(); await fill(); await p.getByLabel("Code de vérification").fill(totp(secret, s + 1)); await p.getByRole("button", { name: "Se connecter" }).click(); await p.getByRole("heading", { name: /^Bonjour/ }).waitFor(); assert.deepEqual(errors, []);
});

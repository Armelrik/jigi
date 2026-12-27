import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium, type Browser, type Page } from "playwright";
import { BASE, Client, PASSWORD, invited, owner } from "./client";

/** Photos de profil et logo : réservés à l'espace, retirés avec l'accès. */
let a: Client, m: Client, other: Client, browser: Browser, png = "", huge = "";
const status = async (c: Client, method: string, path: string, body?: unknown) => (await c.call(method, path, body)).status;
const picture = (c: Client, id: string) => c.raw(`/api/v1/pictures/${id}`);
const draw = (p: Page, w: number, h: number) => p.evaluate(([w, h]) => { const c = document.createElement("canvas"); c.width = w!; c.height = h!; const g = c.getContext("2d")!; g.fillStyle = "#e11d48"; g.fillRect(0, 0, w!, h!); g.fillStyle = "#fde047"; g.fillRect(w! / 4, h! / 4, w! / 2, h! / 2); return c.toDataURL("image/png").split(",")[1]!; }, [w, h]);
before(async () => {
  [a, other, browser] = await Promise.all([owner(), owner("Paul Autre", "Voisin"), chromium.launch()]); m = await invited(a, "Moussa Traoré");
  const p = await browser.newPage(); png = await draw(p, 200, 200); huge = await draw(p, 600, 40); await p.close();
});
after(() => browser?.close());

test("photo : visible des collègues seulement, remplacée, puis retirée", async () => {
  const { id } = await m.ok("PUT", "/me/photo", { data: png }), r = await picture(a, id);
  assert.deepEqual([r.status, r.headers.get("content-type"), r.headers.get("x-content-type-options")], [200, "image/png", "nosniff"]); assert.match(r.headers.get("cache-control")!, /private/); assert.equal(Buffer.from(await r.arrayBuffer()).toString("base64"), png);
  assert.equal((await a.ok("GET", "/members")).find((p: { name: string }) => p.name === "Moussa Traoré").photo, id); assert.equal((await m.ok("GET", "/me")).user.photo, id);
  assert.equal((await picture(other, id)).status, 404); assert.equal((await picture(new Client(), id)).status, 401);
  const next = (await m.ok("PUT", "/me/photo", { data: png })).id; assert.notEqual(next, id); assert.equal((await picture(a, id)).status, 404);
  await m.ok("DELETE", "/me/photo"); assert.equal((await picture(a, next)).status, 404); assert.equal((await m.ok("GET", "/me")).user.photo, null);
});
test("refus : autre format, trop grande, trop lourde", async () => {
  for (const data of ["", "pas du base64", Buffer.from("<svg onload='alert(1)'/>").toString("base64"), huge, "A".repeat(300_000)]) assert.equal(await status(m, "PUT", "/me/photo", { data }), 422, data.slice(0, 20));
});
test("logo : administrateurs seulement ; invitation et entrée de réunion", async () => {
  assert.equal(await status(m, "PUT", "/organization/logo", { data: png }), 403); assert.equal(await status(m, "DELETE", "/organization/logo"), 403);
  const { id } = await a.ok("PUT", "/organization/logo", { data: png }); assert.equal((await m.ok("GET", "/me")).org.logo, id); assert.equal((await picture(other, id)).status, 404); assert.equal((await other.ok("GET", "/me")).org.logo, null);
  const { url } = await a.ok("POST", "/invitations", { email: `${Date.now()}@exemple.test`, role: "MEMBER" }), { meeting } = await a.ok("POST", "/meetings", { kind: "INSTANT" }), p = await (await browser.newContext({ locale: "fr-FR" })).newPage();
  for (const path of [new URL(url).pathname, `/r/${meeting.code}`]) { await p.goto(BASE + path); const img = p.getByAltText("Logo de l'entreprise"); await img.waitFor(); assert.ok(await img.evaluate((e: HTMLImageElement) => e.decode().then(() => e.naturalWidth === 200))); }
  await p.screenshot({ path: "e2e/shots/logo-reunion.png" });
  // Les photos des collègues ne sont pas transmises à un invité externe.
  await a.ok("PUT", "/me/photo", { data: png }); await a.ok("POST", `/rooms/${meeting.code}`, {}); assert.deepEqual((await new Client().ok("GET", `/rooms/${meeting.code}`)).photos, {});
});
test("navigateur : ajouter sa photo et le logo, les voir partout, les retirer", async () => {
  const p = await (await browser.newContext({ locale: "fr-FR", viewport: { width: 1280, height: 900 } })).newPage(), errors: string[] = []; p.on("pageerror", (e) => errors.push(e.message)); p.on("console", (c) => { if (/Content Security/.test(c.text())) errors.push(c.text()); });
  await p.goto(`${BASE}/connexion`); await p.getByLabel("Adresse e-mail").fill(a.email); await p.getByLabel("Mot de passe", { exact: true }).fill(PASSWORD); await p.getByRole("button", { name: "Se connecter" }).click(); await p.getByRole("heading", { name: /^Bonjour/ }).waitFor(); await p.goto(`${BASE}/parametres`);
  // Grande photo rectangulaire : réduite en carré de 256 points par le navigateur.
  const big = Buffer.from(await draw(p, 2400, 1600), "base64"), sent = p.waitForRequest((r) => r.url().endsWith("/me/photo") && r.method() === "PUT"); await p.getByLabel("Photo de profil").setInputFiles({ name: "moi.png", mimeType: "image/png", buffer: big });
  const bytes = Buffer.from((await sent).postDataJSON().data, "base64"); assert.deepEqual([bytes[0], bytes[1]], [0xff, 0xd8]); assert.ok(bytes.length < 60_000); await p.getByRole("button", { name: "Changer la photo" }).waitFor();
  await p.getByLabel("Logo de l'entreprise").first().setInputFiles({ name: "logo.svg", mimeType: "image/svg+xml", buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="300" height="100"><rect width="300" height="100" rx="20" fill="#0f766e"/><circle cx="50" cy="50" r="30" fill="#fff"/></svg>') });
  await p.waitForFunction(() => [...document.querySelectorAll<HTMLImageElement>("aside img")].some((i) => i.naturalWidth === 320 && i.naturalHeight === 107)); await p.waitForTimeout(400); await p.screenshot({ path: "e2e/shots/images.png" });
  await p.getByLabel("Photo de profil").setInputFiles({ name: "faux.png", mimeType: "image/png", buffer: Buffer.from("non") }); await p.getByText("Image non reconnue").waitFor();
  await p.goto(`${BASE}/contacts`); await p.waitForFunction(() => [...document.querySelectorAll<HTMLImageElement>("main li img")].some((i) => i.complete && i.naturalWidth === 256)); await p.setViewportSize({ width: 390, height: 844 }); await p.goto(`${BASE}/parametres`); await p.getByRole("button", { name: "Changer la photo" }).waitFor(); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); await p.screenshot({ path: "e2e/shots/images-mobile.png" });
  await p.getByRole("button", { name: "Retirer la photo" }).click(); await p.getByRole("button", { name: "Ajouter une photo" }).waitFor(); await p.getByRole("button", { name: "Retirer le logo" }).click(); await p.getByRole("button", { name: "Ajouter un logo" }).waitFor(); assert.deepEqual(errors, []);
});
test("accès retiré : la photo disparaît", async () => {
  const { id } = await m.ok("PUT", "/me/photo", { data: png }), who = (await a.ok("GET", "/members")).find((p: { name: string }) => p.name === "Moussa Traoré").id; await a.ok("DELETE", `/members/${who}`); assert.equal((await picture(a, id)).status, 404);
});

import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { after, before, test } from "node:test";
import { chromium, type Browser, type Page } from "playwright";
import { BASE, owner } from "./client";

let browser: Browser; const errors: string[] = [];
before(async () => { mkdirSync("e2e/shots", { recursive: true }); browser = await chromium.launch(); });
after(async () => { await browser?.close(); });
const open = async (o: object = {}): Promise<Page> => { const p = await (await browser.newContext({ locale: "fr-FR", viewport: { width: 1440, height: 900 }, ...o })).newPage(); p.setDefaultTimeout(10_000); p.on("pageerror", (e) => errors.push(e.message)); p.on("console", (x) => { if (x.type() === "error") errors.push(x.text()); }); return p; };
/** Toutes les images sont chargées au défilement, sans débordement latéral. */
const whole = async (p: Page, name: string) => {
  for (const i of await p.locator("main img").all()) { await i.scrollIntoViewIfNeeded(); await i.evaluate((el: HTMLImageElement) => el.decode()); assert.ok(await i.getAttribute("alt")); }
  assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, name); await p.evaluate(() => scrollTo(0, 0)); await p.screenshot({ path: `e2e/shots/${name}.png`, fullPage: true });
};

test("un visiteur arrive sur la présentation, un membre sur son accueil", async () => {
  const r = await fetch(BASE, { redirect: "manual" }); assert.equal(r.status, 307); assert.equal(new URL(r.headers.get("location")!, BASE).pathname, "/presentation"); assert.match((await fetch(`${BASE}/presentation`)).headers.get("x-robots-tag")!, /noindex/, "adresse provisoire non référencée");
  const a = await owner(), home = await a.raw("/"); assert.equal(home.status, 200); assert.match(await home.text(), /Atelier Sahel/);
});
test("ordinateur : tarifs, captures, inscription", async () => {
  const p = await open(); await p.goto(BASE); const prices = p.locator("#tarifs"); await whole(p, "presentation");
  for (const x of ["30\u00a0000", "25\u00a0000", "10 utilisateurs compris, puis 2\u00a0500 FCFA par utilisateur en plus", "Réunions de 40 minutes, jusqu'à 5 personnes"]) await prices.getByText(x, { exact: true }).waitFor();
  assert.equal(await prices.getByRole("link", { name: "Demander l'offre Entreprise" }).getAttribute("href"), "/offre");
  await p.getByRole("link", { name: "Créer un espace gratuit" }).first().click(); await p.waitForURL(/inscription/);
});
test("téléphone, thème sombre et anglais", async () => {
  const p = await open({ viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true }); await p.addInitScript(() => localStorage.setItem("jigi-theme", "dark")); await p.goto(`${BASE}/presentation`); await whole(p, "presentation-mobile");
  await p.getByRole("button", { name: "English" }).click(); await p.getByRole("heading", { name: "Clear pricing, in FCFA" }).waitFor(); await p.getByText("30,000").waitFor(); assert.equal(/[éèêà]/.test((await p.locator("main").innerText()).replace(/Kudi/g, "")), false, "reste du français"); await p.getByRole("link", { name: "Sign in" }).waitFor(); assert.deepEqual(errors, []);
});
test("application Android : lien public vers un fichier privé, sans impasse s'il manque", async () => {
  const r = await fetch(`${BASE}/telecharger/android`, { redirect: "manual", headers: { "x-real-ip": `10.8.${Date.now() % 250}.1` } }); assert.equal(r.status, 302); const to = r.headers.get("location")!; assert.ok(to.endsWith("/presentation") || /application\/jigi-[\d.]+\.apk\?.*X-Amz-Signature=/.test(to), to);
});

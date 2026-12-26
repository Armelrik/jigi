import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import { chromium, type Browser, type Page } from "playwright";
import { BASE, Client, PASSWORD, invited, owner } from "./client";

/** Interface en anglais : choisie à l'accueil ou dans le profil, sans jamais gagner les écrans des autres. */
let a: Client, m: Client, browser: Browser; const errors: string[] = [];
// Mots français qui trahiraient un oubli ; les contenus saisis par les personnes n'en contiennent pas ici.
const FRENCH = /[àâçéèêëîïôûùœ«»]|\b(le|la|les|des|une|vous|votre|pour|avec|dans|sur|aucun|réunion|message[s]? non|envoyer|enregistrer|supprimer|lundi|janvier|aujourd'hui)\b/i;
const page = async (): Promise<Page> => { const p = await (await browser.newContext({ locale: "fr-FR", viewport: { width: 1280, height: 900 } })).newPage(); p.setDefaultTimeout(15_000); p.on("pageerror", (e) => errors.push(e.message)); p.on("console", (x) => { if (x.type() === "error" && /Content Security|hydrat|did not match/i.test(x.text())) errors.push(x.text()); }); return p; };
/** Texte visible, plus les textes lus par les lecteurs d'écran. */
const seen = (p: Page) => p.evaluate(() => [document.title, document.body.innerText, ...[...document.querySelectorAll("[aria-label],[title],[placeholder]")].flatMap((e) => ["aria-label", "title", "placeholder"].map((k) => e.getAttribute(k) ?? ""))].join("\n"));
const clean = async (p: Page, where: string) => { await p.waitForTimeout(400); const bad = (await seen(p)).split("\n").filter((l) => FRENCH.test(l.replace("Langue / Language", "").replace("Français", "").replace("Awa Koné", "").replace(/général/g, ""))); assert.deepEqual(bad, [], where); };
before(async () => { [a, browser] = await Promise.all([owner("Awa Koné", "Sahel Studio"), chromium.launch()]); m = await invited(a, "Sam Reed"); });
after(() => browser?.close());

test("accueil puis application : tout l'écran en anglais, retenu par le compte", async () => {
  const p = await page(); await p.goto(`${BASE}/connexion`); await p.getByRole("button", { name: "English" }).click(); await p.getByRole("heading", { name: "Sign in" }).waitFor(); assert.equal(await p.locator("html").getAttribute("lang"), "en"); await clean(p, "connexion");
  for (const u of ["/inscription", "/mot-de-passe-oublie", "/invitation/xyz", "/r/abc-defg-hij"]) { await p.goto(BASE + u); await clean(p, u); }
  await p.goto(`${BASE}/connexion`); await p.getByLabel("Email address").fill(m.email); await p.getByLabel("Password", { exact: true }).fill("Mauvais-Mot2Passe"); await p.getByRole("button", { name: "Sign in" }).click(); await p.getByText("Incorrect email address or password.").waitFor();
  // La langue du compte l'emporte après la connexion ; elle se change dans le profil.
  await p.getByLabel("Password", { exact: true }).fill(PASSWORD); await p.getByRole("button", { name: "Sign in" }).click(); await p.getByRole("heading", { name: /^Bonjour/ }).waitFor(); await p.goto(`${BASE}/parametres`); await p.getByLabel("Langue").selectOption("en"); await p.getByRole("button", { name: "Enregistrer" }).first().click(); await p.getByRole("heading", { name: "Settings" }).waitFor(); assert.equal((await m.ok("GET", "/me")).user.locale, "en");
  await a.ok("POST", "/meetings", { kind: "SCHEDULED", title: "Kickoff", startAt: new Date(Date.now() + 86_400_000).toISOString(), inviteeIds: [(await a.ok("GET", "/members")).find((x: { name: string }) => x.name === "Sam Reed").id] }); const general = (await a.ok("GET", "/conversations"))[0].id; await a.ok("POST", `/conversations/${general}/messages`, { clientId: randomUUID(), body: "Welcome" }); await a.ok("POST", "/daily", { conversationId: general, days: [1, 2, 3, 4, 5, 6, 7], dueTime: "23:59", timezone: "UTC", questions: ["Done?"] });
  for (const u of ["/", "/reunions", "/equipes", "/agenda", "/daily", "/documents", "/contacts", "/parametres", "/messages"]) { await p.goto(BASE + u); await p.getByRole("heading").first().waitFor(); await clean(p, u); if (u === "/" || u === "/parametres") await p.screenshot({ path: `e2e/shots/en${u === "/" ? "-accueil" : "-parametres"}.png` }); }
  await p.goto(`${BASE}/reunions`); await p.getByRole("button", { name: "Schedule" }).click(); await p.getByLabel("Repeat").selectOption("WEEKLY"); await clean(p, "planifier");
  assert.deepEqual(errors, []);
});
test("invité externe : choisit l'anglais avant d'entrer en réunion", async () => {
  const { meeting } = await a.ok("POST", "/meetings", { kind: "INSTANT", title: "Demo" }); const p = await page(); await p.goto(`${BASE}/r/${meeting.code}`); await p.getByRole("heading", { name: "Demo" }).waitFor(); await p.getByRole("button", { name: "English" }).click(); await p.getByLabel("Your name").waitFor(); await clean(p, "avant réunion"); assert.deepEqual(errors, []);
});
test("rendu simultané dans les deux langues, sans mélange", async () => {
  const get = async (c: Client, lang: string) => { const r = await fetch(`${BASE}/connexion`, { headers: { cookie: `jigi-langue=${lang}` } }); return r.text(); };
  const pages = await Promise.all([...Array(60)].map(async (_, i) => ({ lang: i % 2 ? "en" : "fr", html: await get(a, i % 2 ? "en" : "fr") })));
  for (const { lang, html } of pages) { assert.match(html, new RegExp(`<html lang="${lang}"`)); assert.equal(html.includes("Forgot password"), lang === "en"); assert.equal(html.includes("Mot de passe oublié"), lang === "fr"); assert.equal(html.includes("/langue/en"), lang === "en", "le dictionnaire n'est chargé qu'en anglais"); }
});
test("API : erreurs dans la langue demandée, valeur inconnue refusée", async () => {
  const err = async (h: Record<string, string>) => (await (await fetch(`${BASE}/api/v1/me`, { headers: h })).json()).message; assert.equal(await err({}), "Connectez-vous pour continuer."); assert.equal(await err({ "x-jigi-langue": "en" }), "Sign in to continue."); assert.equal(await err({ cookie: "jigi-langue=en" }), "Sign in to continue."); assert.equal(await err({ "x-jigi-langue": "xx" }), "Connectez-vous pour continuer.");
  assert.equal((await a.call("PATCH", "/me", { locale: "de" })).status, 422); assert.equal((await a.ok("GET", "/me")).user.locale, "fr");
});
test("espace créé en anglais : canal, compte et invitations en anglais", async () => {
  const jar = "jigi-langue=en", email = `en-${randomUUID()}@exemple.test`; const r = await fetch(`${BASE}/api/v1/auth/signup`, { method: "POST", headers: { "content-type": "application/json", origin: BASE, cookie: jar }, body: JSON.stringify({ organization: "Lagos Works", name: "Ada Obi", email, password: PASSWORD }) }); assert.equal(r.status, 200);
  const cookie = r.headers.getSetCookie().map((c) => c.split(";")[0]).join("; "), get = async (p: string) => (await fetch(`${BASE}/api/v1${p}`, { headers: { cookie } })).json(); assert.equal((await get("/me")).user.locale, "en"); assert.deepEqual((await get("/conversations")).map((c: { name: string }) => c.name), ["general"]);
});

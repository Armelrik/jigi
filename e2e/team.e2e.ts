import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { after, before, test } from "node:test";
import { chromium, type Browser, type Page } from "playwright";
import { BASE, Client, PASSWORD, invited, owner } from "./client";

/** Daily, actions et agenda : droits par l'API, puis parcours à l'écran. */
let a: Client, m: Client, out: Client, other: Client, browser: Browser, channel = "", daily = "";
const everyDay = { days: [1, 2, 3, 4, 5, 6, 7], dueTime: "23:59", timezone: "UTC", questions: ["Hier ?", "Aujourd'hui ?", "Blocages ?"] };
const id = async (c: Client, name: string) => (await c.ok("GET", "/members")).find((p: { name: string }) => p.name === name).id as string;
const code = async (c: Client, method: string, path: string, body?: unknown) => (await c.call(method, path, body)).status;
before(async () => {
  a = await owner(); [m, out, other] = await Promise.all([invited(a, "Moussa Traoré"), invited(a, "Fatou Diallo"), owner("Autre", "Autre société")]); mkdirSync("e2e/shots", { recursive: true });
  channel = (await a.ok("POST", "/conversations", { kind: "CHANNEL", name: "produit", visibility: "PRIVATE", memberIds: [await id(a, "Moussa Traoré")] })).id;
  browser = await chromium.launch();
});
after(async () => { await browser?.close(); });

test("Daily : seul un responsable le crée, seuls les membres du canal le voient", async () => {
  assert.equal(await code(m, "POST", "/daily", { ...everyDay, conversationId: channel }), 403); assert.equal(await code(other, "POST", "/daily", { ...everyDay, conversationId: channel }), 404);
  daily = (await a.ok("POST", "/daily", { ...everyDay, conversationId: channel })).id; assert.equal(await code(a, "POST", "/daily", { ...everyDay, conversationId: channel }), 409);
  assert.equal((await m.ok("GET", "/daily")).length, 1);
  for (const c of [out, other]) { assert.deepEqual(await c.ok("GET", "/daily"), []); assert.equal(await code(c, "GET", `/daily/${daily}`), 404); assert.equal(await code(c, "POST", `/daily/${daily}/response`, { answers: ["x", "", ""] }), 404); assert.equal(await code(c, "PATCH", `/daily/${daily}`, { active: false }), 404); }
  assert.equal(await code(m, "PATCH", `/daily/${daily}`, { active: false }), 403);
});
test("Daily : réponse, correction, absence, puis questions modifiées sans toucher à la journée", async () => {
  assert.equal(await code(m, "POST", `/daily/${daily}/response`, { answers: ["", "", ""] }), 422); assert.equal(await code(m, "POST", `/daily/${daily}/response`, { answers: ["une seule"] }), 422);
  await Promise.all([a.ok("POST", `/daily/${daily}/response`, { answers: ["Démo", "Tests", ""] }), m.ok("POST", `/daily/${daily}/response`, { absent: true })]);
  await m.ok("POST", `/daily/${daily}/response`, { answers: ["API", "Écrans", "Accès serveur"] });
  await a.ok("PATCH", `/daily/${daily}`, { questions: ["Nouvelle question"] });
  const r = await a.ok("GET", `/daily/${daily}`); assert.deepEqual(r.questions, everyDay.questions); assert.equal(r.responses.length, 2); assert.deepEqual(r.missing, []); assert.deepEqual(r.responses.find((x: { name: string }) => x.name === "Moussa Traoré").answers, ["API", "Écrans", "Accès serveur"]);
  assert.deepEqual((await a.ok("GET", `/daily/${daily}?jour=2027-01-04`)).questions, ["Nouvelle question"]); assert.equal((await a.ok("GET", `/daily/${daily}?jour=2020-01-01`)).canAnswer, false);
  assert.equal(await code(m, "POST", `/daily/${daily}/recap`, { clientId: randomUUID(), text: "Non" }), 403);
  const clientId = randomUUID(); for (let i = 0; i < 2; i++) await a.ok("POST", `/daily/${daily}/recap`, { clientId, text: "Récapitulatif relu" });
  assert.equal((await m.ok("GET", `/conversations/${channel}/messages`)).messages.filter((x: { body: string }) => x.body === "Récapitulatif relu").length, 1);
  await a.ok("PATCH", `/daily/${daily}`, { active: false }); assert.equal(await code(m, "POST", `/daily/${daily}/response`, { answers: ["x", "", ""] }), 409); assert.equal((await m.ok("GET", "/daily"))[0].today, null); await a.ok("PATCH", `/daily/${daily}`, { active: true, questions: everyDay.questions });
});
test("actions : confiées par le responsable, avancées par la personne chargée", async () => {
  const [moussa, fatou] = [await id(a, "Moussa Traoré"), await id(a, "Fatou Diallo")], act = { dailyId: daily, title: "Demander l'accès", assigneeId: moussa, dueOn: "2027-06-30" };
  assert.equal(await code(m, "POST", "/actions", act), 403); assert.equal(await code(out, "POST", "/actions", act), 404); assert.equal(await code(a, "POST", "/actions", { ...act, assigneeId: fatou }), 422); assert.equal(await code(a, "POST", "/actions", { ...act, dueOn: "2027-02-30" }), 422);
  const x = (await a.ok("POST", "/actions", act)).id; assert.equal((await m.ok("GET", "/actions"))[0].dueOn, "2027-06-30");
  assert.equal(await code(m, "PATCH", `/actions/${x}`, { title: "Autre" }), 403); assert.equal(await code(m, "PATCH", `/actions/${x}`, { dueOn: null }), 403); assert.equal(await code(m, "DELETE", `/actions/${x}`), 403);
  for (const c of [out, other]) assert.equal(await code(c, "PATCH", `/actions/${x}`, { status: "DONE" }), 404);
  await m.ok("PATCH", `/actions/${x}`, { status: "DONE" }); assert.deepEqual(await m.ok("GET", "/actions"), []); await a.ok("DELETE", `/actions/${x}`);
});
test("agenda : chacun ses réunions, modification et retour des réponses", async () => {
  const start = new Date(Date.now() + 2 * 86_400_000), range = `/calendar?de=${new Date(Date.now()).toISOString()}&a=${new Date(Date.now() + 5 * 86_400_000).toISOString()}`;
  const { meeting } = await a.ok("POST", "/meetings", { kind: "SCHEDULED", title: "Point produit", description: "Ordre du jour", startAt: start.toISOString(), inviteeIds: [await id(a, "Moussa Traoré")] });
  assert.equal((await m.ok("GET", range)).length, 1); for (const c of [out, other]) assert.deepEqual(await c.ok("GET", range), []);
  assert.equal(await code(a, "GET", "/calendar?de=2027-01-01&a=2028-01-01"), 422); assert.equal(await code(a, "GET", "/calendar"), 422);
  await m.ok("POST", `/meetings/${meeting.id}/rsvp`, { response: "ACCEPTED" });
  assert.equal(await code(m, "PATCH", `/meetings/${meeting.id}`, { title: "Non" }), 403); assert.equal(await code(a, "PATCH", `/meetings/${meeting.id}`, { startAt: "2020-01-01T10:00:00Z" }), 422);
  await a.ok("PATCH", `/meetings/${meeting.id}`, { title: "Point équipe", description: "" }); let x = (await m.ok("GET", range))[0]; assert.equal(x.title, "Point équipe"); assert.equal(x.description, null); assert.equal(x.myResponse, "ACCEPTED");
  await a.ok("PATCH", `/meetings/${meeting.id}`, { startAt: new Date(start.getTime() + 3_600_000).toISOString() }); x = (await m.ok("GET", range))[0]; assert.equal(x.myResponse, "PENDING");
});
test("documents : rien d'un canal privé pour les autres", async () => { for (const c of [a, out, other]) assert.deepEqual(await c.ok("GET", "/files?q=%25&type=images"), { more: false, files: [] }); });

test("à l'écran : remplir le Daily, publier le récapitulatif, confier une action, ouvrir l'agenda", async () => {
  const errors: string[] = [], open = async (c: Client, o = {}): Promise<Page> => { const p = await (await browser.newContext({ locale: "fr-FR", viewport: { width: 1440, height: 900 }, ...o })).newPage(); p.setDefaultTimeout(12_000); p.on("pageerror", (e) => errors.push(e.message)); p.on("console", (x) => { if (x.type() === "error" && /Content Security|hydrat/i.test(x.text())) errors.push(x.text()); }); await p.goto(`${BASE}/connexion`); await p.getByLabel("Adresse e-mail").fill(c.email); await p.getByLabel("Mot de passe", { exact: true }).fill(PASSWORD); await p.getByRole("button", { name: "Se connecter" }).click(); await p.getByRole("heading", { name: /^Bonjour/ }).waitFor(); return p; };
  const general = (await a.ok("GET", "/conversations")).find((c: { name: string }) => c.name === "général").id; await a.ok("POST", "/daily", { ...everyDay, conversationId: general });
  const [pa, pm] = await Promise.all([open(a), open(m, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })]);
  await pm.getByText("Votre Daily #général vous attend").click(); await pm.getByRole("textbox", { name: "Hier ?" }).fill("Page d'accueil terminée"); await pm.reload(); assert.equal(await pm.getByRole("textbox", { name: "Hier ?" }).inputValue(), "Page d'accueil terminée");
  await pm.getByRole("textbox", { name: "Blocages ?" }).fill("Il me manque le logo"); await pm.screenshot({ path: "e2e/shots/daily-mobile.png" }); await pm.getByRole("button", { name: "Envoyer" }).click(); await pm.getByRole("button", { name: "Modifier" }).waitFor();
  await pa.getByRole("link", { name: /^Daily/ }).first().click(); await pa.getByRole("button", { name: /#général/ }).click(); await pa.getByRole("textbox", { name: "Aujourd'hui ?" }).fill("Préparer la démo"); await pa.getByRole("button", { name: "Envoyer" }).click(); await pa.getByText("Il me manque le logo").waitFor();
  await pa.getByRole("button", { name: "Ajouter" }).click(); await pa.getByLabel("Action", { exact: true }).fill("Envoyer le logo à Moussa"); await pa.getByLabel("Confier à").selectOption({ label: "Awa Koné" }); await pa.getByRole("button", { name: "Confier l'action" }).click(); await pa.getByTestId("action").waitFor(); await pa.screenshot({ path: "e2e/shots/daily.png" });
  await pa.getByRole("button", { name: "Récapitulatif" }).click(); assert.match(await pa.getByLabel(/Relisez/).inputValue(), /Moussa Traoré : Il me manque le logo[\s\S]*Sans réponse : Fatou Diallo/); await pa.getByRole("button", { name: "Publier dans le canal" }).click(); await pa.getByRole("dialog").waitFor({ state: "detached" });
  await pa.getByRole("button", { name: "Réglages" }).click(); await pa.waitForTimeout(200); await pa.screenshot({ path: "e2e/shots/daily-reglages.png" }); await pa.getByLabel("Fermer", { exact: true }).click();
  await pa.getByRole("link", { name: "Agenda", exact: true }).click(); const d = new Date(Date.now() + 2 * 86_400_000 + 3_600_000), key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  await pa.locator("[data-day]").first().waitFor();
  if (!(await pa.locator(`[data-day="${key}"]`).count())) await pa.getByLabel("Période suivante").click();
  await pa.locator(`[data-day="${key}"]`).click(); await pa.getByRole("heading", { name: "Point équipe" }).waitFor(); await pa.screenshot({ path: "e2e/shots/agenda.png" });
  await pa.getByRole("button", { name: "Modifier" }).click(); await pa.getByLabel("Sujet").fill("Point hebdo"); await pa.getByRole("button", { name: "Enregistrer" }).click(); await pa.getByRole("heading", { name: "Point hebdo" }).waitFor(); await pa.getByRole("button", { name: "Semaine" }).click(); await pa.waitForTimeout(400); await pa.screenshot({ path: "e2e/shots/agenda-semaine.png" });
  await pm.goto(`${BASE}/agenda`); await pm.waitForTimeout(600); await pm.screenshot({ path: "e2e/shots/agenda-mobile.png" }); assert.equal(await pm.evaluate(() => document.documentElement.scrollWidth), 390);
  await pa.goto(BASE); await pa.getByText("Mes actions").waitFor(); await pa.screenshot({ path: "e2e/shots/accueil-equipe.png" });
  assert.deepEqual(errors, []);
});

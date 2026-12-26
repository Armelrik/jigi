import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import { chromium, type Browser } from "playwright";
import { BASE, Client, PASSWORD, invited, owner } from "./client";

/** Équipes : entrer ouvre canaux, réunions et fichiers ; sortir les ferme ; rien ne fuit hors de l'équipe. */
let a: Client, lead: Client, m: Client, out: Client, other: Client, browser: Browser, team = "", channel = "", meeting = "";
const ids: Record<string, string> = {};
const status = async (c: Client, method: string, path: string, body?: unknown) => (await c.call(method, path, body)).status;
const convs = async (c: Client) => (await c.ok("GET", "/conversations")).filter((x: { teamId: string | null }) => x.teamId === team).map((x: { name: string }) => x.name).sort();
const meets = async (c: Client) => (await c.ok("GET", "/meetings")).filter((x: { teamId: string | null }) => x.teamId === team).map((x: { id: string }) => x.id);
const files = async (c: Client) => (await c.ok("GET", `/files?equipe=${team}`)).files.map((f: { name: string }) => f.name);
before(async () => {
  [a, other, browser] = await Promise.all([owner(), owner("Paul Autre", "Voisin"), chromium.launch()]);
  lead = await invited(a, "Léa Responsable", "MANAGER"); m = await invited(a, "Moussa Traoré"); out = await invited(a, "Fatou Diallo");
  for (const p of await a.ok("GET", "/members")) ids[p.name] = p.id;
});
after(() => browser?.close());

test("création : réservée aux responsables, nom unique, premier canal ouvert à l'équipe seule", async () => {
  assert.equal(await status(m, "POST", "/teams", { name: "Produit" }), 403); assert.equal(await status(lead, "POST", "/teams", { name: " " }), 422);
  team = (await lead.ok("POST", "/teams", { name: "Produit", description: "Appli mobile", memberIds: [ids["Moussa Traoré"], randomUUID()] })).id;
  assert.equal(await status(a, "POST", "/teams", { name: "PRODUIT" }), 409);
  assert.deepEqual([await convs(lead), await convs(m), await convs(out), await convs(a)], [["produit"], ["produit"], [], []]);
  const seen = (await out.ok("GET", "/teams"))[0]; assert.deepEqual([seen.mine, seen.canManage, seen.members.map((x: { name: string; lead: boolean }) => [x.name, x.lead])], [false, false, [["Léa Responsable", true], ["Moussa Traoré", false]]]);
  // Un canal porte déjà ce nom : l'équipe est créée quand même.
  await a.ok("POST", "/conversations", { kind: "CHANNEL", name: "ventes" }); const t2 = (await a.ok("POST", "/teams", { name: "Ventes" })).id; assert.ok((await a.ok("GET", "/conversations")).some((c: { name: string; teamId: string }) => c.name === "ventes-2" && c.teamId === t2)); await a.ok("DELETE", `/teams/${t2}`);
});
test("canal, fichier et réunion de l'équipe : invisibles hors de l'équipe", async () => {
  channel = (await m.ok("POST", "/conversations", { kind: "CHANNEL", name: "maquettes", teamId: team, visibility: "PUBLIC" })).id;
  assert.equal(await status(out, "POST", "/conversations", { kind: "CHANNEL", name: "intrus", teamId: team }), 403);
  const f = await m.ok("POST", `/conversations/${channel}/files`, { name: "maquette.txt", size: 2, mime: "text/plain" }); await fetch(f.url, { method: "PUT", body: "ok", headers: { "content-type": "application/octet-stream" } }); await m.ok("POST", `/files/${f.file.id}`); await m.ok("POST", `/conversations/${channel}/messages`, { clientId: randomUUID(), body: "", fileIds: [f.file.id] });
  const plan = { kind: "SCHEDULED", title: "Point produit", startAt: new Date(Date.now() + 86400_000).toISOString(), durationMin: 30, teamId: team };
  meeting = (await lead.ok("POST", "/meetings", plan)).meeting.id; assert.equal(await status(out, "POST", "/meetings", plan), 403);
  assert.deepEqual([await convs(lead), await files(lead), await meets(m)], [["maquettes", "produit"], ["maquette.txt"], [meeting]]);
  for (const c of [out, a, other]) assert.deepEqual([await convs(c), await files(c), await meets(c)], [[], [], []]);
  assert.equal(await status(out, "GET", `/conversations/${channel}/messages`), 404); assert.equal(await status(m, "POST", `/conversations/${channel}/members`, { memberId: ids["Fatou Diallo"] }), 409);
});
test("autre organisation : l'équipe n'existe pas", async () => {
  assert.deepEqual(await other.ok("GET", "/teams"), []);
  for (const [method, path, body] of [["PATCH", "", { name: "Volée" }], ["DELETE", "", undefined], ["POST", "/members", { memberIds: [ids["Fatou Diallo"]] }], ["DELETE", "/members", undefined]] as const) assert.equal(await status(other, method, `/teams/${team}${path}`, body), 404, `${method} ${path}`);
  assert.equal(await status(other, "POST", "/conversations", { kind: "CHANNEL", name: "vol", teamId: team }), 404);
});
test("arrivée et départ : tout s'ouvre, puis tout se ferme", async () => {
  for (const c of [m, out]) assert.equal(await status(c, "POST", `/teams/${team}/members`, { memberIds: [ids["Fatou Diallo"]] }), 403);
  await lead.ok("POST", `/teams/${team}/members`, { memberIds: [ids["Fatou Diallo"]] }); assert.deepEqual([await convs(out), await files(out), await meets(out)], [["maquettes", "produit"], ["maquette.txt"], [meeting]]);
  assert.equal(await status(m, "DELETE", `/teams/${team}/members?memberId=${ids["Fatou Diallo"]}`), 403); assert.equal(await status(m, "PATCH", `/teams/${team}/members`, { memberId: ids["Moussa Traoré"], lead: true }), 403);
  await lead.ok("DELETE", `/teams/${team}/members?memberId=${ids["Fatou Diallo"]}`); assert.deepEqual([await convs(out), await files(out), await meets(out)], [[], [], []]); assert.equal(await status(out, "GET", `/conversations/${channel}/messages`), 404);
  await lead.ok("PATCH", `/teams/${team}/members`, { memberId: ids["Moussa Traoré"], lead: true }); await m.ok("POST", `/teams/${team}/members`, { memberIds: [ids["Fatou Diallo"]] }); await out.ok("DELETE", `/teams/${team}/members`); assert.deepEqual(await convs(out), []);
  // Arrivée et création de canal en même temps : personne ne manque un canal.
  await Promise.all([lead.ok("POST", `/teams/${team}/members`, { memberIds: [ids["Fatou Diallo"]] }), ...["un", "deux", "trois"].map((name) => m.ok("POST", "/conversations", { kind: "CHANNEL", name, teamId: team }))]); assert.deepEqual(await convs(out), ["deux", "maquettes", "produit", "trois", "un"]);
  // Compte retiré de l'espace : il sort aussi de l'équipe.
  await a.ok("DELETE", `/members/${ids["Fatou Diallo"]}`); assert.ok(!(await lead.ok("GET", "/teams"))[0].members.some((x: { name: string }) => x.name === "Fatou Diallo"));
});
test("navigateur : page d'équipe, canal, réunion, messagerie et annuaire", async () => {
  const p = await (await browser.newContext({ locale: "fr-FR", viewport: { width: 1280, height: 900 } })).newPage(), errors: string[] = []; p.on("pageerror", (e) => errors.push(e.message)); p.on("dialog", (d) => void d.accept());
  await p.goto(`${BASE}/connexion`); await p.getByLabel("Adresse e-mail").fill(lead.email); await p.getByLabel("Mot de passe", { exact: true }).fill(PASSWORD); await p.getByRole("button", { name: "Se connecter" }).click(); await p.getByRole("heading", { name: /^Bonjour/ }).waitFor();
  await p.getByRole("navigation", { name: "Navigation principale" }).getByRole("link", { name: "Équipes" }).click(); await p.getByRole("button", { name: "Nouvelle équipe" }).click(); await p.getByLabel(/^Nom de l'équipe/).fill("Support client"); await p.getByRole("checkbox", { name: "Moussa Traoré" }).check(); await p.getByRole("button", { name: "Créer l'équipe" }).click();
  await p.getByRole("heading", { name: "Support client" }).waitFor(); await p.getByRole("link", { name: "support-client" }).waitFor(); assert.equal(await p.getByTestId("membre").count(), 2);
  await p.getByRole("button", { name: "Nouveau canal" }).click(); await p.getByLabel(/^Nom du canal/).fill("tickets"); await p.getByRole("button", { name: "Créer le canal" }).click(); await p.getByRole("link", { name: "tickets" }).waitFor();
  await p.getByRole("button", { name: "Réunir l'équipe" }).click(); assert.equal(await p.getByLabel("Équipe conviée").locator("option:checked").textContent(), "Support client"); assert.ok(await p.getByRole("dialog").getByRole("checkbox", { name: "Moussa Traoré" }).isChecked()); await p.keyboard.press("Escape");
  await p.goto(`${BASE}/equipes/${team}`); await p.getByText("Point produit").waitFor(); await p.getByText("maquette.txt").waitFor(); await p.screenshot({ path: "e2e/shots/equipe.png", fullPage: true });
  await p.setViewportSize({ width: 390, height: 844 }); await p.waitForTimeout(300); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "déborde sur mobile"); await p.screenshot({ path: "e2e/shots/equipe-mobile.png", fullPage: true }); await p.setViewportSize({ width: 1280, height: 900 });
  await p.goto(`${BASE}/messages`); await p.getByRole("group", { name: "Produit", exact: true }).getByRole("link", { name: "maquettes" }).waitFor(); await p.screenshot({ path: "e2e/shots/equipe-messages.png" });
  await p.goto(`${BASE}/contacts`); await p.getByLabel("Filtrer par équipe").selectOption({ label: "Produit" }); await p.waitForFunction(() => document.querySelectorAll("main ul.card > li").length === 2);
  assert.deepEqual(errors, []);
});
test("suppression : l'équipe disparaît, les échanges restent", async () => {
  await lead.ok("DELETE", `/teams/${team}`); assert.equal((await m.ok("GET", `/conversations/${channel}/messages`)).messages.length, 1); assert.equal((await m.ok("GET", "/meetings")).some((x: { id: string }) => x.id === meeting), true);
});

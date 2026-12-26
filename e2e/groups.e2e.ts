import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import { chromium, type Browser } from "playwright";
import { BASE, Client, PASSWORD, invited, owner } from "./client";

/** Discussions de groupe : visibles de leurs seuls membres, sans créer de canal. */
let a: Client, m: Client, f: Client, out: Client, other: Client, browser: Browser, group = "";
const ids: Record<string, string> = {}, msg = (body: string) => ({ clientId: randomUUID(), body });
const status = async (c: Client, method: string, path: string, body?: unknown) => (await c.call(method, path, body)).status;
const seen = async (c: Client) => (await c.ok("GET", "/conversations")).find((x: { id: string }) => x.id === group);
before(async () => {
  [a, other, browser] = await Promise.all([owner(), owner("Paul Autre", "Voisin"), chromium.launch()]);
  m = await invited(a, "Moussa Traoré"); f = await invited(a, "Fatou Diallo"); out = await invited(a, "Issa Ba", "ADMIN");
  for (const p of await a.ok("GET", "/members")) ids[p.name] = p.id;
});
after(() => browser?.close());

test("création : deux collègues au moins, et les mêmes personnes retrouvent leur groupe", async () => {
  const two = [ids["Awa Koné"], ids["Fatou Diallo"]];
  assert.equal(await status(m, "POST", "/conversations", { kind: "GROUP", memberIds: [ids["Fatou Diallo"], ids["Moussa Traoré"], randomUUID()] }), 422);
  const made = await Promise.all([m.ok("POST", "/conversations", { kind: "GROUP", memberIds: two }), f.ok("POST", "/conversations", { kind: "GROUP", memberIds: [ids["Moussa Traoré"], ids["Awa Koné"]] })]);
  group = made[0].id; assert.equal(made[1].id, group, "deux créations simultanées : un seul groupe");
  assert.notEqual((await m.ok("POST", "/conversations", { kind: "GROUP", name: "Autre sujet", memberIds: two })).id, group);
  assert.deepEqual([(await seen(m)).name, (await seen(a)).name], ["Awa Koné, Fatou Diallo", "Fatou Diallo, Moussa Traoré"]);
});
test("hors du groupe, même administrateur : rien n'est visible", async () => {
  await m.ok("POST", `/conversations/${group}/messages`, msg("surprise pour Issa")); assert.deepEqual([(await seen(a)).unread, (await seen(a)).kind], [1, "GROUP"]);
  for (const c of [out, other]) {
    assert.equal(await seen(c), undefined); assert.equal((await c.ok("GET", "/search?q=surprise")).messages.length, 0);
    for (const [method, path, body] of [["GET", "/messages", undefined], ["POST", "/messages", msg("x")], ["POST", "/members", {}], ["DELETE", `/members?memberId=${ids["Fatou Diallo"]}`, undefined], ["PATCH", "", { name: "Volé" }], ["POST", "/files", { name: "a.txt", size: 2, mime: "text/plain" }]] as const) assert.equal(await status(c, method, `/conversations/${group}${path}`, body), 404, `${method} ${path}`);
    assert.equal(await status(c, "POST", "/meetings", { kind: "CALL", conversationId: group }), 404);
  }
  assert.equal(await status(a, "POST", "/daily", { conversationId: group, days: [1], dueTime: "10:00", timezone: "UTC", questions: ["?"] }), 403);
  assert.equal((await a.ok("GET", "/search?q=surprise")).messages[0].where, "Groupe");
});
test("nom, ajout, retrait, départ et relève", async () => {
  await f.ok("PATCH", `/conversations/${group}`, { name: "Anniversaire" }); assert.equal((await seen(a)).name, "Anniversaire"); await f.ok("PATCH", `/conversations/${group}`, { name: "" }); assert.equal((await seen(a)).customName, null);
  const general = (await a.ok("GET", "/conversations")).find((c: { kind: string }) => c.kind === "CHANNEL").id; assert.equal(await status(a, "PATCH", `/conversations/${general}`, { name: "x" }), 404);
  await f.ok("POST", `/conversations/${group}/members`, { memberId: ids["Issa Ba"] }); assert.equal((await out.ok("GET", `/conversations/${group}/messages`)).messages.length, 1); assert.equal((await seen(out)).unread, 0);
  const text = (await a.ok("GET", `/conversations/${group}/messages`)).messages[0].id; assert.equal(await status(a, "DELETE", `/messages/${text}`), 403, "un administrateur ne modère pas un groupe");
  const boss = (await seen(m)).canManage ? m : f, peer = boss === m ? f : m, name = boss === m ? "Moussa Traoré" : "Fatou Diallo";
  assert.equal(await status(peer, "DELETE", `/conversations/${group}/members?memberId=${ids["Issa Ba"]}`), 403); await boss.ok("DELETE", `/conversations/${group}/members?memberId=${ids["Issa Ba"]}`); assert.equal(await seen(out), undefined);
  await a.ok("DELETE", `/members/${ids[name]}`); const left = await seen(peer); assert.deepEqual([left.memberIds.length, left.name], [2, "Awa Koné"]);
  await a.ok("DELETE", `/conversations/${group}/members`); assert.equal(await seen(a), undefined); assert.deepEqual([(await seen(peer)).canManage, (await seen(peer)).name], [true, "Groupe"], "la personne restante prend la suite");
});
test("navigateur : créer, écrire, mentionner, renommer, partir d'une discussion privée", async () => {
  const b = await owner(), x = await invited(b, "Lina Sow"); await invited(b, "Omar Sy"); await invited(b, "Zoé Ly");
  const p = await (await browser.newContext({ locale: "fr-FR", viewport: { width: 1280, height: 900 } })).newPage(), errors: string[] = []; p.on("pageerror", (e) => errors.push(e.message));
  await p.goto(`${BASE}/connexion`); await p.getByLabel("Adresse e-mail").fill(b.email); await p.getByLabel("Mot de passe", { exact: true }).fill(PASSWORD); await p.getByRole("button", { name: "Se connecter" }).click(); await p.getByRole("heading", { name: /^Bonjour/ }).waitFor(); await p.goto(`${BASE}/messages`);
  await p.getByRole("button", { name: "Nouveau" }).click(); const d = p.getByRole("dialog"); await d.getByRole("button", { name: "Groupe", exact: true }).click(); await d.getByRole("checkbox", { name: "Lina Sow" }).check(); assert.ok(await d.getByRole("button", { name: "Créer le groupe" }).isDisabled()); await d.getByRole("checkbox", { name: "Omar Sy" }).check(); await p.screenshot({ path: "e2e/shots/groupe-creation.png" }); await d.getByRole("button", { name: "Créer le groupe" }).click();
  await p.getByRole("heading", { name: "Lina Sow, Omar Sy" }).waitFor(); const box = p.getByLabel("Écrire un message"); await box.pressSequentially("Bonjour @Lin"); await p.getByRole("button", { name: "Lina Sow", exact: true }).click(); await box.press("Enter"); await p.getByTestId("message").getByText("@Lina Sow").waitFor();
  assert.equal((await x.ok("GET", "/conversations")).find((c: { kind: string }) => c.kind === "GROUP").mentions, 1);
  await p.getByRole("button", { name: "Membres du groupe" }).click(); await p.getByLabel("Nom du groupe").fill("Projet site"); await p.getByRole("button", { name: "Enregistrer le nom" }).click(); await p.getByRole("heading", { name: "Projet site" }).waitFor(); await p.screenshot({ path: "e2e/shots/groupe.png" });
  await p.getByRole("button", { name: "Nouveau" }).click(); await p.getByRole("dialog").getByRole("button", { name: /Zoé Ly/ }).click(); await p.getByRole("button", { name: "Créer un groupe avec Zoé Ly" }).click(); assert.ok(await p.getByRole("dialog").getByRole("checkbox", { name: "Zoé Ly" }).isChecked()); await p.getByRole("dialog").getByRole("checkbox", { name: "Omar Sy" }).check(); await p.getByRole("button", { name: "Créer le groupe" }).click(); await p.getByRole("heading", { name: "Omar Sy, Zoé Ly" }).waitFor();
  await p.setViewportSize({ width: 390, height: 844 }); await p.waitForTimeout(300); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); await p.screenshot({ path: "e2e/shots/groupe-mobile.png" }); assert.deepEqual(errors, []);
});

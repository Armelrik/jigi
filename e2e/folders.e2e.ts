import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import { chromium, type Browser } from "playwright";
import { BASE, Client, PASSWORD, invited, owner } from "./client";

/** Dossiers de documents : classer n'ouvre jamais un fichier à quelqu'un de plus. */
let a: Client, m: Client, x: Client, general: string, file: string, secret: string, browser: Browser;
async function share(c: Client, conv: string, name: string): Promise<string> { const f = await c.ok("POST", `/conversations/${conv}/files`, { name, size: 2, mime: "text/plain" }); await fetch(f.url, { method: "PUT", body: "ok", headers: { "content-type": "application/octet-stream" } }); await c.ok("POST", `/files/${f.file.id}`); await c.ok("POST", `/conversations/${conv}/messages`, { clientId: randomUUID(), body: "", fileIds: [f.file.id] }); return f.file.id; }
const names = async (c: Client, folder: string) => (await c.ok("GET", `/files?dossier=${folder}`)).files.map((f: { name: string }) => f.name).sort();
before(async () => { [a, x, browser] = await Promise.all([owner(), owner("Paul Autre", "Voisin"), chromium.launch()]); m = await invited(a, "Moussa Traoré"); general = (await a.ok("GET", "/conversations"))[0].id; const priv = (await a.ok("POST", "/conversations", { kind: "CHANNEL", name: "direction", visibility: "PRIVATE" })).id; [file, secret] = await Promise.all([share(a, general, "devis.txt"), share(a, priv, "salaires.txt")]); });
after(() => browser?.close());
test("créer, classer, filtrer ; un fichier privé classé reste invisible aux autres", async () => {
  const { id } = await m.ok("POST", "/folders", { name: "Clients" }); assert.equal((await a.call("POST", "/folders", { name: "clients" })).status, 409); assert.equal((await a.call("POST", "/folders", { name: "  " })).status, 422); await a.ok("POST", "/folders", { name: "Client_" }); await a.ok("POST", "/folders", { name: "Client%" });
  await m.ok("PATCH", `/files/${file}`, { folderId: id }); await a.ok("PATCH", `/files/${secret}`, { folderId: id });
  assert.deepEqual(await names(a, id), ["devis.txt", "salaires.txt"]); assert.deepEqual(await names(m, id), ["devis.txt"]); assert.deepEqual(await names(a, "aucun"), []); assert.equal((await m.call("PATCH", `/files/${secret}`, { folderId: null })).status, 404);
  assert.deepEqual(await x.ok("GET", "/folders"), []); assert.deepEqual(await names(x, id), []); for (const [method, body] of [["PATCH", { name: "Volé" }], ["DELETE", undefined]] as const) assert.equal((await x.call(method, `/folders/${id}`, body)).status, 404); assert.equal((await x.call("PATCH", `/files/${file}`, { folderId: null })).status, 404); const theirs = (await x.ok("POST", "/folders", { name: "Clients" })).id; assert.equal((await a.call("PATCH", `/files/${file}`, { folderId: theirs })).status, 404);
});
test("seuls l'auteur et un administrateur modifient ; supprimer garde les fichiers", async () => {
  const mine = (await a.ok("POST", "/folders", { name: "Archives" })).id; assert.equal((await m.call("PATCH", `/folders/${mine}`, { name: "Autre" })).status, 403); assert.equal((await m.call("DELETE", `/folders/${mine}`)).status, 403); await a.ok("PATCH", `/folders/${mine}`, { name: "archives" });
  await a.ok("PATCH", `/files/${file}`, { folderId: mine }); await a.ok("DELETE", `/folders/${mine}`); assert.deepEqual(await names(a, "aucun"), ["devis.txt"]); assert.equal((await fetch((await a.raw(`/api/v1/files/${file}`)).headers.get("location")!)).status, 200);
});
test("navigateur : créer un dossier et y classer un fichier", async () => {
  const p = await (await browser.newContext({ locale: "fr-FR", viewport: { width: 1280, height: 900 } })).newPage(), errors: string[] = []; p.on("pageerror", (e) => errors.push(e.message));
  await p.goto(`${BASE}/connexion`); await p.getByLabel("Adresse e-mail").fill(a.email); await p.getByLabel("Mot de passe", { exact: true }).fill(PASSWORD); await p.getByRole("button", { name: "Se connecter" }).click(); await p.getByRole("heading", { name: /^Bonjour/ }).waitFor(); await p.goto(`${BASE}/documents`);
  await p.getByRole("button", { name: "Nouveau dossier" }).click(); await p.getByLabel("Nom du dossier").fill("Contrats 2027"); await p.getByRole("button", { name: "Créer le dossier" }).click(); await p.getByText("Aucun fichier trouvé").waitFor(); await p.getByRole("button", { name: "Tous les dossiers" }).click(); await p.getByRole("button", { name: "Classer devis.txt" }).click(); await p.getByRole("dialog").getByRole("combobox").selectOption({ label: "Contrats 2027" }); await p.getByRole("button", { name: "Classer", exact: true }).click(); await p.getByRole("dialog").waitFor({ state: "detached" });
  await p.getByRole("button", { name: "Contrats 2027", exact: true }).click(); await p.waitForFunction(() => document.querySelectorAll('[data-testid="document"]').length === 1); await p.getByText("devis.txt").waitFor(); await p.screenshot({ path: "e2e/shots/dossiers.png" }); await p.setViewportSize({ width: 390, height: 844 }); await p.waitForTimeout(300); await p.screenshot({ path: "e2e/shots/dossiers-mobile.png" }); assert.deepEqual(errors, []);
});

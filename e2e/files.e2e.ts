import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { after, before, test } from "node:test";
import { chromium, type Browser } from "playwright";
import { BASE, Client, PASSWORD, invited, owner } from "./client";

/** Contre un vrai stockage S3 (variables S3_* du serveur, origine locale autorisée par `pnpm storage:cors`). */
let a: Client, m: Client, x: Client, general: string, general0: string, secret: string, browser: Browser;
const msg = (body: string, fileIds: string[]) => ({ clientId: randomUUID(), body, fileIds });
const start = (c: Client, conv: string, name: string, size: number, mime = "") => c.call("POST", `/conversations/${conv}/files`, { name, size, mime });
const put = (url: string, body: string | Uint8Array<ArrayBuffer>) => fetch(url, { method: "PUT", body, headers: { "content-type": "application/octet-stream" } }).then((r) => r.status);
async function upload(c: Client, conv: string, name: string, body: string, mime = "") { const r = await start(c, conv, name, Buffer.byteLength(body), mime); assert.equal(r.status, 200, JSON.stringify(r.body)); assert.equal(await put(r.body.url, body), 200); return (await c.ok("POST", `/files/${r.body.file.id}`)).id as string; }
const link = async (c: Client, id: string, q = "") => { const r = await c.raw(`/api/v1/files/${id}${q}`); return { status: r.status, url: r.headers.get("location")! }; };
before(async () => {
  [a, x] = await Promise.all([owner(), owner("Paul Autre", "Autre")]); m = await invited(a, "Moussa Traoré"); general = (await a.ok("GET", "/conversations"))[0].id; general0 = (await x.ok("GET", "/conversations"))[0].id;
  secret = (await a.ok("POST", "/conversations", { kind: "CHANNEL", name: "direction", visibility: "PRIVATE" })).id; browser = await chromium.launch({ proxy: process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: "localhost" } : undefined });
});
after(async () => { await browser?.close(); });

test("envoi, lecture par un collègue, nom conservé, suppression", async () => {
  const id = await upload(a, general, "Devis été.html", "<script>1</script>", "text/html"); assert.equal((await link(m, id)).status, 404, "pas encore envoyé : auteur seul"); assert.equal((await link(a, id)).status, 303);
  const sent = await a.ok("POST", `/conversations/${general}/messages`, msg("", [id])); assert.deepEqual(sent.files.map((f: { name: string; size: number; image: boolean }) => [f.name, f.size, f.image]), [["Devis été.html", 18, false]]);
  const l = await link(m, id, "?apercu"), r = await fetch(l.url); assert.equal(r.status, 200); assert.equal(await r.text(), "<script>1</script>"); assert.equal(r.headers.get("content-type"), "application/octet-stream"); assert.match(r.headers.get("content-disposition")!, /^attachment; .*Devis%20%C3%A9t%C3%A9\.html/);
  assert.equal((await fetch(l.url.split("?")[0]!)).status, 403, "sans signature"); assert.equal((await m.call("POST", `/conversations/${general}/messages`, msg("vol", [id]))).status, 409, "fichier d'un autre"); assert.equal((await a.call("POST", `/conversations/${general}/messages`, msg("bis", [id]))).status, 409, "déjà envoyé");
  await a.ok("DELETE", `/messages/${sent.id}`); assert.equal((await link(a, id)).status, 404); let gone = 0; for (let i = 0; i < 20 && gone !== 404; i++) { await new Promise((ok) => setTimeout(ok, 250)); gone = (await fetch(l.url)).status; } assert.equal(gone, 404, "objet effacé du stockage");
});
test("droits : canal privé, autre entreprise, anonyme", async () => {
  const id = await upload(a, secret, "salaires.csv", "x"); await a.ok("POST", `/conversations/${secret}/messages`, msg("confidentiel", [id]));
  for (const c of [m, x]) { assert.equal((await link(c, id)).status, 404); assert.equal((await start(c, secret, "a.txt", 1)).status, 404); assert.equal((await c.call("POST", `/files/${id}`)).status, 404); await c.call("DELETE", `/files/${id}`); }
  assert.equal((await link(new Client(), id)).status, 401); assert.equal((await link(a, id)).status, 303);
  const other = await upload(a, secret, "b.txt", "b"); assert.equal((await a.call("POST", `/conversations/${general}/messages`, msg("fuite", [other]))).status, 409, "un fichier ne change pas de conversation");
});
test("limites : programme, taille, taille mensongère, envoi incomplet, quota", async () => {
  assert.equal((await start(a, general, "outil.EXE", 5)).body.code, "file_type"); assert.equal((await start(a, general, "gros.zip", 51 * 1024 ** 2)).body.code, "file_size"); assert.equal((await start(a, general, "vide", 0)).status, 422); assert.equal((await a.call("POST", `/conversations/${general}/messages`, msg("", []))).status, 422);
  const lie = (await start(a, general, "petit.txt", 3)).body; assert.equal(await put(lie.url, "bien plus gros"), 403); assert.equal((await a.call("POST", `/files/${lie.file.id}`)).body.code, "incomplete"); assert.equal((await a.call("POST", `/conversations/${general}/messages`, msg("", [lie.file.id]))).status, 409);
  const big = await Promise.all(Array.from({ length: 7 }, (_, i) => start(x, general0, `v${i}.zip`, 50 * 1024 ** 2))); assert.deepEqual(big.map((r) => r.body.code ?? "ok").sort(), ["ok", "ok", "ok", "ok", "ok", "quota", "quota"], "250 Mo, même en parallèle");
});
test("navigateur : joindre, aperçu, téléchargement", async () => {
  const ctx = await browser.newContext({ locale: "fr-FR", viewport: { width: 1280, height: 800 }, acceptDownloads: true }), p = await ctx.newPage(), bad: string[] = []; p.setDefaultTimeout(12_000); p.on("console", (e) => { if (e.type() === "error") bad.push(e.text()); });
  await p.goto(`${BASE}/connexion`); await p.getByLabel("Adresse e-mail").fill(a.email); await p.getByLabel("Mot de passe", { exact: true }).fill(PASSWORD); await p.getByRole("button", { name: "Se connecter" }).click(); await p.getByRole("heading", { name: /^Bonjour/ }).waitFor(); await p.goto(`${BASE}/messages/${general}`);
  await p.getByLabel("Fichiers à joindre").setInputFiles([{ name: "logo.png", mimeType: "image/png", buffer: readFileSync("public/icon-512.png") }, { name: "Compte rendu.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4 essai") }, { name: "virus.exe", mimeType: "", buffer: Buffer.from("x") }]);
  await p.getByRole("alert").filter({ hasText: "programme" }).waitFor(); await p.getByLabel("Retirer virus.exe").click(); await p.getByLabel("Écrire un message").fill("Voici les documents"); const send = p.getByRole("button", { name: "Envoyer", exact: true }); await p.waitForFunction(() => !document.querySelector<HTMLButtonElement>('button[aria-label="Envoyer"]')!.disabled); await send.click();
  const row = p.getByTestId("message").filter({ hasText: "Voici les documents" }); await row.waitFor(); await p.waitForFunction(() => { const i = document.querySelector<HTMLImageElement>('img[alt="logo.png"]'); return !!i && i.naturalWidth > 0; });
  const [d] = await Promise.all([p.waitForEvent("download"), row.getByText("Compte rendu.pdf").click()]); assert.equal(d.suggestedFilename(), "Compte rendu.pdf"); assert.equal(readFileSync(await d.path(), "utf8"), "%PDF-1.4 essai"); await p.screenshot({ path: "e2e/shots/fichiers.png" });
  assert.deepEqual(bad.filter((e) => /Content Security|CORS/i.test(e)), []);
});

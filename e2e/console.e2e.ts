import assert from "node:assert/strict";
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { mkdirSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, test } from "node:test";
import { PrismaPg } from "@prisma/adapter-pg";
import { chromium, type Browser, type Page } from "playwright";
import { PrismaClient } from "../src/generated/prisma/client";
import { stepAt, totp } from "../src/server/totp";
import { BASE, Client, PASSWORD, invited, owner } from "./client";

/** Console de gestion : fermée à tous sauf aux personnes inscrites en base, demandes, offres et factures. */
const app = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.APP_DATABASE_URL }) });
interface Mail { to: { email: string }[]; subject: string; textContent: string }
const mails: Mail[] = [], PORT = 3056, WITH = `http://localhost:${PORT}`, today = new Date().toISOString().slice(0, 10);
const fake = createServer((q, r) => { let b = ""; q.on("data", (c) => (b += c)); q.on("end", () => { mails.push(JSON.parse(b)); r.writeHead(201).end('{"messageId":"x"}'); }); });
let server: ChildProcess, browser: Browser, boss: Client, shop: Client, staff: Client, id = "", ids: { boss: string };
const operator = (c: Client, ...a: string[]) => execFileSync("pnpm", ["exec", "tsx", "scripts/operator.ts", c.email, ...a]).toString();
const status = async (c: Client, method: string, path: string, body?: unknown) => (await c.call(method, path, body)).status;
const wait = async (fn: () => boolean) => { for (let i = 0; i < 40 && !fn(); i++) await new Promise((r) => setTimeout(r, 100)); assert.ok(fn()); };
/** Même session, sur le serveur où les e-mails sont actifs. */
const mailed = async (c: Client, method: string, path: string, body?: unknown) => { const r = await c.raw(`${WITH}/api/v1${path}`, { method, ...(body ? { body: JSON.stringify(body) } : {}), headers: { origin: WITH, "content-type": "application/json" } }); assert.equal(r.status, 200, `${method} ${path}`); return r.json(); };
const as = <T>(key: string, v: string, fn: (tx: Pick<PrismaClient, "invoice" | "organization" | "offerRequest" | "$executeRaw" | "message" | "file" | "membership">) => Promise<T>) => app.$transaction(async (tx) => { await tx.$executeRaw`SELECT set_config(${key}, ${v}, true)`; return fn(tx); });
const SETTINGS = { name: "Éditeur d'essai", details: "1 rue de l'Essai\nN° 000", payment: "Mobile Money : 00 00 00 00", taxRate: "18", taxNote: "Mention d'essai" };
before(async () => {
  mkdirSync("e2e/shots", { recursive: true }); await new Promise<void>((ok) => fake.listen(0, ok));
  server = spawn("node", ["node_modules/next/dist/bin/next", "start", "-p", String(PORT)], { stdio: "ignore", env: { ...process.env, APP_URL: WITH, BREVO_API_KEY: "essai", BREVO_API_URL: `http://localhost:${(fake.address() as AddressInfo).port}`, NODE_USE_ENV_PROXY: "" } });
  [boss, shop, browser] = await Promise.all([owner("Gérante Jigi", "Équipe Jigi"), owner("Paul Client", `Boutique ${Date.now()}`), chromium.launch()]); staff = await invited(shop, "Employé Client");
  id = (await shop.ok("GET", "/me")).org.id; ids = { boss: (await boss.ok("GET", "/me")).user.id };
  await app.user.updateMany({ where: { email: { in: [boss.email, shop.email] } }, data: { emailVerifiedAt: new Date() } });
  for (let i = 0; i < 80; i++) { if (await fetch(`${WITH}/api/v1/health`).then((r) => r.ok, () => false)) return; await new Promise((r) => setTimeout(r, 250)); } throw new Error("second serveur absent");
});
after(async () => { server.kill(); fake.close(); operator(boss, "--retirer"); await browser.close(); await app.$disconnect(); });

test("fermée : visiteur, client, inscrit sans double authentification, application mobile", async () => {
  assert.equal(await status(new Client(), "GET", "/platform"), 401);
  for (const [m, p, b] of [["GET", "/platform"], ["GET", `/platform/spaces/${id}`], ["PATCH", `/platform/spaces/${id}`, { mode: "GIFT" }], ["PUT", "/platform/settings", SETTINGS], ["POST", "/platform/invoices", { spaceId: id, months: 1 }], ["PATCH", `/platform/invoices/${id}`, { action: "cancel" }], ["PATCH", `/platform/requests/${id}`, { state: "WON" }], ["DELETE", `/platform/requests/${id}`]] as const) assert.equal(await status(shop, m, p, b), 404, `${m} ${p}`);
  assert.equal((await shop.raw("/console")).status, 404); assert.equal((await shop.ok("GET", "/me")).operator, false);
  assert.match(operator(boss), /Il reste/); assert.equal((await boss.ok("GET", "/me")).operator, true); assert.equal((await boss.call("GET", "/platform")).body.code, "operator_mfa"); assert.match(await (await boss.raw("/console")).text(), /Protégez d/);
  const { secret } = await boss.ok("POST", "/me/security/mfa", { password: PASSWORD }); await boss.ok("PATCH", "/me/security/mfa", { code: totp(secret, stepAt() - 1) }); assert.equal(await status(boss, "GET", "/platform"), 200);
  const { token } = await new Client().ok("POST", "/auth/login", { email: boss.email, password: PASSWORD, code: totp(secret, stepAt()), client: "mobile" }); assert.equal((await fetch(`${BASE}/api/v1/me`, { headers: { authorization: `Bearer ${token}` } })).status, 200); assert.equal((await fetch(`${BASE}/api/v1/platform`, { headers: { authorization: `Bearer ${token}` } })).status, 404);
});
test("base : l'application ne peut ni s'inscrire elle-même, ni lire au-delà de la liste", async () => {
  await assert.rejects(app.operator.createMany({ data: [{ userId: ids.boss }] })); await assert.rejects(app.operator.deleteMany());
  const other = (await shop.ok("GET", "/me")).user.id;
  assert.equal(await as("app.operator_id", other, (tx) => tx.organization.count()), 0, "identifiant non inscrit"); assert.ok((await as("app.operator_id", ids.boss, (tx) => tx.organization.count())) >= 2);
  assert.deepEqual(await as("app.operator_id", ids.boss, async (tx) => [await tx.message.count(), await tx.file.count(), (await tx.organization.updateMany({ data: { plan: "ENTERPRISE" } })).count]), [0, 0, 0], "ni contenu, ni écriture");
  assert.equal(await app.offerRequest.count(), 0); assert.equal(await app.invoice.count(), 0);
});
test("demande d'offre : gardée, signalée par e-mail, robots ignorés", async () => {
  const c = new Client(), ask = { kind: "COMPANY", company: "Sahel Textile", name: "Issa Ouédraogo", email: "issa@exemple.test", phone: "+226 70 00 00 00", users: "15", message: "Bonjour" };
  assert.equal(await status(c, "POST", "/requests", { ...ask, email: "faux" }), 422); await mailed(c, "POST", "/requests", ask); await mailed(c, "POST", "/requests", { ...ask, company: "Robot", site: "x" });
  await wait(() => mails.some((m) => m.to[0]!.email === boss.email && m.subject === "Nouvelle demande Jigi : Sahel Textile" && m.textContent.includes("15 utilisateurs")));
  await staff.ok("POST", "/requests", { ...ask, company: "Employé" }); await shop.ok("POST", "/requests", { ...ask, company: "Client connu", users: "" });
  const list = (await boss.ok("GET", "/platform")).requests as { id: string; company: string; spaceId: string | null; state: string }[], of = (n: string) => list.find((r) => r.company === n);
  assert.deepEqual([of("Sahel Textile")!.spaceId, of("Robot"), of("Employé")!.spaceId, of("Client connu")!.spaceId], [null, undefined, null, id]);
  await boss.ok("PATCH", `/platform/requests/${of("Employé")!.id}`, { state: "LOST" }); await boss.ok("DELETE", `/platform/requests/${of("Employé")!.id}`); assert.equal((await boss.ok("GET", "/platform")).requests.some((r: { company: string }) => r.company === "Employé"), false);
  for (let i = 0; i < 3; i++) await c.call("POST", "/requests", ask); assert.equal(await status(c, "POST", "/requests", ask), 429);
});
test("offre Entreprise : droits, facture, paiement, correction, renouvellement et relances", async () => {
  await boss.ok("PUT", "/platform/settings", SETTINGS); assert.equal(await status(boss, "POST", "/platform/invoices", { spaceId: id, months: 1 }), 409, "espace gratuit");
  assert.equal(await status(boss, "PATCH", `/platform/spaces/${id}`, { mode: "COMPANY", users: 9 }), 422); assert.equal(await status(boss, "PATCH", `/platform/spaces/${id}`, { mode: "KUDI" }), 409);
  await boss.ok("PATCH", `/platform/spaces/${id}`, { mode: "COMPANY", users: 12, months: 3, details: "Boutique SARL\nOuagadougou" });
  const org = await shop.ok("GET", "/organization"); assert.deepEqual([org.members.limit, org.room, org.maxDuration, org.offer], [12, 20, 240, false]); assert.equal(org.audit[0].action, "organization.plan"); assert.equal(org.audit[0].who, "Jigi");
  const i = await mailed(boss, "POST", "/platform/invoices", { spaceId: id, months: 3 }); assert.deepEqual([i.monthly, i.net, i.tax, i.total, i.state, i.start], [35_000, 105_000, 18_900, 123_900, "DUE", today]); assert.match(i.number, /^JIGI-\d{4}-\d{4}$/);
  await wait(() => mails.some((m) => m.to[0]!.email === shop.email && m.subject === `Facture Jigi ${i.number}` && m.textContent.includes("Mobile Money") && m.textContent.includes(`${WITH}/factures/${i.id}`)));
  assert.equal(await status(boss, "POST", "/platform/invoices", { spaceId: id, months: 1 }), 409, "déjà une facture due");
  const page = await (await shop.raw(`/factures/${i.id}`)).text(); assert.match(page, /Boutique SARL/); assert.match(page, /Éditeur d(&#x27;|')essai/); assert.equal((await staff.raw(`/factures/${i.id}`)).status, 404); assert.equal((await (await owner()).raw(`/factures/${i.id}`)).status, 404); assert.equal((await boss.raw(`/factures/${i.id}`)).status, 200);
  assert.deepEqual([(await shop.ok("GET", "/organization")).invoices.length, (await staff.ok("GET", "/organization")).invoices.length], [1, 0]);
  // Changer l'émetteur ne réécrit pas le passé.
  await boss.ok("PUT", "/platform/settings", { ...SETTINGS, name: "Nouveau nom", taxRate: "0" }); assert.match(await (await shop.raw(`/factures/${i.id}`)).text(), /Éditeur d(&#x27;|')essai/);
  const pay = { action: "pay", paidOn: today, method: "MOBILE", reference: "OM-1" }, inv = `/platform/invoices/${i.id}`; assert.equal(await status(boss, "PATCH", inv, { ...pay, paidOn: "2999-01-01" }), 422);
  assert.deepEqual((await Promise.all([1, 2].map(() => status(boss, "PATCH", inv, pay)))).sort(), [200, 409], "un seul enregistrement"); assert.equal(await status(boss, "PATCH", inv, { action: "cancel" }), 409);
  const paid = async () => (await boss.ok("GET", "/platform")).spaces.find((s: { id: string }) => s.id === id).paidUntil; assert.equal(await paid(), i.end); await boss.ok("PATCH", inv, { action: "unpay" }); assert.equal(await paid(), null); await boss.ok("PATCH", inv, pay);
  // Fin de période proche : la suivante se prépare seule, une seule fois, puis deux relances.
  const near = new Date(Date.now() + 5 * 86_400_000); await as("app.tenant_id", id, (tx) => tx.invoice.updateMany({ where: { id: i.id }, data: { periodEnd: near } })); await mailed(shop, "GET", "/me"); await wait(() => mails.filter((m) => m.to[0]!.email === shop.email).length === 2);
  const list = (await shop.ok("GET", "/organization")).invoices; assert.equal(list.length, 2); assert.deepEqual([list[0].start, list[0].state, list[0].total, list[0].months], [near.toISOString().slice(0, 10), "DUE", 105_000, 3]);
  await as("app.tenant_id", id, (tx) => tx.invoice.updateMany({ where: { id: list[0].id }, data: { dueOn: new Date(Date.now() - 86_400_000) } })); await mailed(shop, "GET", "/me"); assert.equal((await shop.ok("GET", "/organization")).invoices[0].late, true);
  // Autre serveur, donc sans la pause d'une heure : la relance est marquée, une seule fois.
  const fresh = await owner("Relance Test", "Relance"), f = (await fresh.ok("GET", "/me")).org.id; await app.user.updateMany({ where: { email: fresh.email }, data: { emailVerifiedAt: new Date() } }); await boss.ok("PATCH", `/platform/spaces/${f}`, { mode: "COMPANY", users: 10, months: 1 });
  const g = await boss.ok("POST", "/platform/invoices", { spaceId: f, months: 1 }); await as("app.tenant_id", f, (tx) => tx.invoice.updateMany({ where: { id: g.id }, data: { dueOn: new Date(Date.now() - 86_400_000) } })); await mailed(fresh, "GET", "/me"); await wait(() => mails.some((m) => m.subject === `Rappel : facture Jigi ${g.number} à régler`)); assert.equal(await as("app.tenant_id", f, (tx) => tx.invoice.findFirst().then((x) => x!.reminders)), 1);
  // Espace supprimé : la facture reste.
  await fresh.ok("DELETE", "/organization", { name: "Relance", password: PASSWORD }); const kept = (await boss.ok("GET", "/platform")).invoices.find((x: { id: string }) => x.id === g.id); assert.deepEqual([kept.spaceId, kept.customer.name], [null, "Relance"]); assert.equal(Number(g.number.slice(-4)), Number(list[0].number.slice(-4)) + 1, "numéros continus");
});
test("offre illimitée offerte, puis retour au gratuit", async () => {
  await boss.ok("PATCH", `/platform/spaces/${id}`, { mode: "GIFT" }); const o = await shop.ok("GET", "/organization"); assert.deepEqual([o.members.limit, o.minutes.limit, o.storage.limit, o.recording.usage.limit, o.room], [null, null, null, null, 50]);
  assert.equal(await status(boss, "POST", "/platform/invoices", { spaceId: id, months: 1 }), 409, "jamais facturée"); await boss.ok("PATCH", `/platform/spaces/${id}`, { mode: "FREE" }); assert.equal((await shop.ok("GET", "/me")).org.plan, "FREE");
});
test("navigateur : demande, console, facture", async () => {
  const errors: string[] = [], name = (await shop.ok("GET", "/me")).org.name as string;
  const page = async (c: Client | null, o: object = {}): Promise<Page> => { const x = await browser.newContext({ locale: "fr-FR", viewport: { width: 1280, height: 900 }, ...o }); if (c) await x.addCookies([...c.jar].map(([name, value]) => ({ name, value, domain: "localhost", path: "/", secure: name.startsWith("__Host-") }))); const p = await x.newPage(); p.setDefaultTimeout(10_000); p.on("pageerror", (e) => errors.push(e.message)); p.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); }); p.on("dialog", (d) => void d.accept()); return p; };
  const fits = async (p: Page) => assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  const v = await page(null, { viewport: { width: 360, height: 780 }, extraHTTPHeaders: { "x-real-ip": `10.9.${Date.now() % 250}.7` } }); await v.goto(`${BASE}/presentation`); await v.getByRole("link", { name: "Demander l'offre Entreprise" }).click(); await v.getByLabel("Entreprise", { exact: true }).fill("Maison Bobo"); await v.getByLabel("Votre nom").fill("Fatou Diallo"); await v.getByLabel("Adresse e-mail").fill("fatou@exemple.test"); await fits(v); await v.screenshot({ path: "e2e/shots/offre-mobile.png", fullPage: true }); await v.getByRole("button", { name: "Envoyer la demande" }).click(); await v.getByText("Votre demande est bien arrivée.").waitFor();
  const p = await page(boss); await p.goto(BASE); await p.getByRole("link", { name: "Console" }).click(); await p.getByRole("tab", { name: /Demandes/ }).click(); await p.getByText("Maison Bobo").first().waitFor(); await p.screenshot({ path: "e2e/shots/console-demandes.png" });
  await p.getByRole("tab", { name: /Espaces/ }).click(); await p.getByLabel("Rechercher un espace").fill(name); await p.screenshot({ path: "e2e/shots/console.png" }); await p.getByRole("button", { name: new RegExp(name) }).click(); const d = p.getByRole("dialog"); await d.getByLabel("Offre").selectOption("COMPANY"); await d.getByLabel("Utilisateurs").fill("14"); await d.getByText("40 000 FCFA HT par mois").waitFor(); await d.getByRole("button", { name: "Enregistrer l'offre" }).click(); await d.getByText("Offre enregistrée.").waitFor();
  await d.getByRole("button", { name: "Annuler la facture" }).click(); await d.getByText("Facture annulée.").waitFor(); await d.getByRole("button", { name: /Créer la facture/ }).click(); await d.getByText("Facture créée.").waitFor(); await d.getByRole("button", { name: "Paiement reçu" }).click(); await d.getByLabel("Référence du paiement").fill("VIR-7"); await p.screenshot({ path: "e2e/shots/console-espace.png" }); await d.getByRole("button", { name: "Enregistrer le paiement" }).click(); await d.getByText(/réf\. VIR-7/).waitFor();
  await d.getByRole("button", { name: "Fermer" }).click(); for (const [t, f] of [["Factures", "factures"], ["Réglages", "reglages"]] as const) { await p.getByRole("tab", { name: t }).click(); await p.screenshot({ path: `e2e/shots/console-${f}.png` }); }
  const m = await page(boss, { viewport: { width: 360, height: 780 } }); await m.goto(`${BASE}/console`); for (const t of [/Espaces/, /Demandes/, /Factures/, /Réglages/]) { await m.getByRole("tab", { name: t }).click(); await fits(m); }
  const c = await page(shop); await c.goto(`${BASE}/parametres`); await c.getByRole("link", { name: /JIGI-/ }).first().waitFor(); const href = await c.getByRole("link", { name: /JIGI-/ }).first().getAttribute("href"); await c.goto(BASE + href); await c.getByText(/Payée le/).waitFor(); await c.screenshot({ path: "e2e/shots/facture.png" }); await c.emulateMedia({ media: "print" }); await c.pdf({ path: "e2e/shots/facture.pdf", format: "A4" });
  assert.deepEqual(errors, []);
});

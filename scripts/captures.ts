/**
 * Captures de la page de présentation : vraie interface, entreprise et échanges fictifs.
 * À lancer contre un serveur local de production et un serveur LiveKit : `pnpm exec tsx scripts/captures.ts`.
 */
import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { createServer } from "node:http";
import { chromium, type Page } from "playwright";
import { PrismaPg } from "@prisma/adapter-pg";
import sharp from "sharp";
import { BASE, Client, PASSWORD, invited, owner } from "../e2e/client";
import { PrismaClient } from "../src/generated/prisma/client";

const OUT = "public/presentation", mockup = createServer((_q, r) => { r.setHeader("content-type", "text/html; charset=utf-8"); r.end(SITE); });
const SITE = `<title>Maquette du site</title><style>body{margin:0;font:18px Inter,system-ui,sans-serif;color:#1c2a22;background:#fbf8f2}nav{display:flex;justify-content:space-between;padding:26px 64px;font-weight:600}nav span{margin-left:34px;font-weight:500}main{display:grid;grid-template-columns:1.1fr 1fr;gap:56px;padding:56px 64px;align-items:center}h1{font-size:58px;line-height:1.08;margin:0 0 22px}p{font-size:21px;color:#54645a;margin:0 0 32px}b{display:inline-block;background:#c2571b;color:#fff;padding:16px 28px;border-radius:12px}.g{display:grid;grid-template-columns:1fr 1fr;gap:18px}.g i{display:block;height:190px;border-radius:20px}section{display:flex;gap:20px;padding:0 64px}section div{flex:1;background:#fff;border-radius:18px;padding:22px}</style><nav>Atelier Sahel<div><span>Collections</span><span>L'atelier</span><span>Contact</span></div></nav><main><div><h1>Le mobilier fait main, livré chez vous</h1><p>Des pièces en bois local, dessinées et fabriquées dans notre atelier.</p><b>Voir la collection</b></div><div class=g><i style="background:#d9a066"></i><i style="background:#7a9e7e;height:240px"></i><i style="background:#c2571b;height:210px"></i><i style="background:#e8d5b5"></i></div></main><section><div>Fabrication en 3 semaines</div><div>Livraison partout au pays</div><div>Garantie 5 ans</div></section>`;
const msg = (c: Client, conv: string, body: string, replyToId?: string) => c.ok("POST", `/conversations/${conv}/messages`, { clientId: randomUUID(), body, replyToId });
const at = (day: number, h: number, m = 0) => { const d = new Date(); d.setDate(d.getDate() + ((8 - d.getDay()) % 7 || 7) + day); d.setHours(h, m, 0, 0); return d.toISOString(); };

(async () => {
  mkdirSync(OUT, { recursive: true }); await new Promise<void>((ok) => mockup.listen(3997, ok));
  const awa = await owner(), [moussa, fatou, issa, lina] = await Promise.all(["Moussa Traoré", "Fatou Diallo", "Issa Ouédraogo", "Lina Sow"].map((n) => invited(awa, n))) as [Client, Client, Client, Client];
  await Promise.all(([[awa, "Directrice"], [moussa, "Développeur"], [fatou, "Commerciale"], [issa, "Chef d'atelier"], [lina, "Designer"]] as const).map(([c, title]) => c.ok("PATCH", "/me", { title })));
  const me = await awa.ok("GET", "/me"), org = me.org.id as string, id = new Map<string, string>((await awa.ok("GET", "/members")).map((p: { id: string; name: string }) => [p.name, p.id])), all = [...id.values()];
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.APP_DATABASE_URL }) }), tag = (n: string) => `@[${n}](${id.get(n)})`;
  await db.$transaction(async (tx) => { await tx.$executeRaw`SELECT set_config('app.tenant_id', ${org}, true)`; await tx.organization.update({ where: { id: org }, data: { plan: "BUSINESS" } }); });

  // Messages
  const channel = async (name: string, topic: string) => (await awa.ok("POST", "/conversations", { kind: "CHANNEL", name, topic, memberIds: all.filter((x) => x !== id.get("Awa Koné")) })).id as string;
  const site = await channel("site-web", "Refonte du site et mise en ligne le 15 janvier"), shop = await channel("atelier", "Fabrication et livraisons");
  await msg(issa, shop, "Les six tables sont prêtes, livraison jeudi matin."); await msg(fatou, shop, `Parfait, je préviens le client. ${tag("Awa Koné")} tu valides ?`);
  await msg(moussa, site, "Bonjour à tous, la page d'accueil est en ligne sur l'espace de test."); await msg(lina, site, "Très beau résultat ! J'ai ajusté les couleurs des boutons ce matin.");
  await msg(awa, site, `Bravo à vous deux. ${tag("Fatou Diallo")} peux-tu relire les textes avant ce soir ?`); const last = await msg(fatou, site, "Oui, je m'en occupe après mon rendez-vous de 14 h.");
  await msg(moussa, site, "On fait le point ensemble à 16 h, j'ai prévu la réunion."); await Promise.all([awa, lina].map((c) => c.ok("POST", `/messages/${last.id}/reactions`, { emoji: "👍" })));
  for (const [c, text] of [[fatou, "Le client a signé le devis !"], [issa, "J'ai besoin de ton accord pour le bois."]] as const) { const d = await c.ok("POST", "/conversations", { kind: "DM", memberId: id.get("Awa Koné") }); await msg(c, d.id, text); }

  // Agenda, Daily, actions
  const plan = (title: string, startAt: string, durationMin: number, inviteeIds = all.filter((x) => x !== id.get("Awa Koné")), more = {}) => awa.ok("POST", "/meetings", { kind: "SCHEDULED", title, startAt, durationMin, inviteeIds, ...more });
  await plan("Point d'équipe", at(0, 9), 30, undefined, { repeat: { every: "WORKDAYS", count: 5, timezone: "UTC" } });
  await Promise.all([plan("Revue du site", at(0, 14), 60), plan("Rendez-vous client", at(1, 11), 60, [id.get("Fatou Diallo")!]), plan("Atelier couleurs", at(2, 14), 90, [id.get("Lina Sow")!]), plan("Budget du trimestre", at(3, 10, 30), 60), plan("Formation vente", at(4, 14), 120)]);
  const daily = (await awa.ok("POST", "/daily", { conversationId: site, days: [1, 2, 3, 4, 5, 6, 7], dueTime: "23:59", timezone: "UTC", questions: ["Qu'as-tu terminé ?", "Que fais-tu aujourd'hui ?", "Un blocage ?"] })).id as string;
  for (const [c, answers] of [[moussa, ["La page d'accueil et le menu mobile", "Le formulaire de contact", "Il me manque les photos de l'atelier"]], [lina, ["Les couleurs et les icônes", "La page Collections", ""]], [awa, ["Le contrat avec l'imprimeur", "La relecture des textes avec Fatou", ""]]] as const) await c.ok("POST", `/daily/${daily}/response`, { answers });
  for (const [title, who] of [["Envoyer les photos de l'atelier", "Issa Ouédraogo"], ["Relire les textes du site", "Fatou Diallo"], ["Préparer la page Collections", "Lina Sow"]] as const) await awa.ok("POST", "/actions", { dailyId: daily, title, assigneeId: id.get(who) });

  // Réunion terminée, avec transcription et compte rendu validé
  const { meeting } = await awa.ok("POST", "/meetings", { kind: "INSTANT", title: "Lancement du nouveau site", inviteeIds: all.filter((x) => x !== id.get("Awa Koné")) }), p = (text: string, min: number, s = 0) => ({ text, at: (min * 60 + s) * 1000 });
  await awa.ok("POST", `/rooms/${meeting.code}`, {}); await awa.ok("POST", `/meetings/${meeting.id}/control`, { action: "end" });
  const minutes = { summary: [p("La page d'accueil et le menu mobile sont terminés.", 0, 42), p("Les textes seront relus avant la fin de la semaine.", 3, 15)], decisions: [p("Le site sera mis en ligne le 15 janvier.", 6, 30), p("Le paiement par Mobile Money sera proposé dès l'ouverture.", 9, 5)], questions: [p("Qui répondra aux messages des clients le week-end ?", 12, 48)], actions: [p("Envoyer les photos de l'atelier à Moussa avant vendredi.", 14, 20)] };
  await db.$transaction(async (tx) => { await tx.$executeRaw`SELECT set_config('app.tenant_id', ${org}, true)`; await tx.recording.create({ data: { tenantId: org, meetingId: meeting.id, startedBy: id.get("Awa Koné")!, video: false, transcribe: true, state: "READY", audioEgress: randomUUID(), audioSize: 8_640_000n, videoSize: 0n, durationMs: 1_080_000, textState: "DONE", minutesState: "APPROVED", minutes, approvedBy: id.get("Awa Koné")!, approvedAt: new Date(), segments: [{ s: 42_000, e: 70_000, t: "Bonjour à tous. Moussa, la page d'accueil et le menu mobile sont terminés, c'est bien cela ?" }, { s: 72_000, e: 95_000, t: "Oui, tout est en place sur l'espace de test. Il manque seulement les photos de l'atelier." }] } }); });

  const browser = await chromium.launch({ channel: "chromium", args: ["--use-fake-device-for-media-stream", "--auto-select-tab-capture-source-by-title=Maquette du site"] });
  const open = async (c: Client, o: object = {}): Promise<Page> => { const x = await browser.newContext({ locale: "fr-FR", permissions: ["camera", "microphone"], viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2, ...o }), pg = await x.newPage(); pg.setDefaultTimeout(20_000); await pg.goto(`${BASE}/connexion`); await pg.getByLabel("Adresse e-mail").fill(c.email); await pg.getByLabel("Mot de passe", { exact: true }).fill(PASSWORD); await pg.getByRole("button", { name: "Se connecter" }).click(); await pg.getByRole("heading", { name: /^Bonjour/ }).waitFor(); return pg; };
  const dark = (pg: Page) => pg.addInitScript(() => localStorage.setItem("jigi-theme", "dark"));
  const shot = async (pg: Page, name: string, o: object = {}) => { await pg.waitForTimeout(900); await sharp(await pg.screenshot(o)).webp({ quality: 82 }).toFile(`${OUT}/${name}.webp`); console.log(name); };
  try {
    const [a, tel, m, l, f] = await Promise.all([open(awa), open(fatou, { viewport: { width: 390, height: 800 }, isMobile: true, hasTouch: true }), open(moussa), open(lina), open(fatou)]);
    // Son de la réunion : silence de la bonne durée, le fichier n'existe pas dans le stockage.
    const wav = Buffer.alloc(44 + 8000 * 1080, 128); wav.write("RIFF", 0); wav.writeUInt32LE(wav.length - 8, 4); wav.write("WAVEfmt ", 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(8000, 24); wav.writeUInt32LE(8000, 28); wav.writeUInt16LE(1, 32); wav.writeUInt16LE(8, 34); wav.write("data", 36); wav.writeUInt32LE(wav.length - 44, 40);
    await a.route("**/recordings/*/media**", (r) => r.fulfill({ body: wav, contentType: "audio/wav" }));
    await a.goto(`${BASE}/messages/${site}`); await a.getByText("On fait le point").first().waitFor(); await shot(a, "messages");
    await dark(tel); await tel.goto(`${BASE}/messages/${site}`); await tel.getByText("On fait le point").first().waitFor(); await shot(tel, "telephone");
    await a.goto(`${BASE}/agenda`); await a.getByRole("button", { name: "Semaine" }).click(); await a.getByRole("button", { name: /suivante/i }).click(); await a.getByText("Budget du").first().waitFor(); await a.locator("button[data-day]").first().click(); await a.getByText("Revue du site").last().waitFor(); await shot(a, "agenda");
    await a.goto(`${BASE}/reunions/${meeting.id}`); await a.getByText("Compte rendu", { exact: true }).waitFor(); await shot(a, "compte-rendu");
    await dark(a); await a.goto(`${BASE}/daily`); await a.getByText("Il me manque les photos").waitFor(); await shot(a, "daily");
    const call = (await awa.ok("POST", "/meetings", { kind: "INSTANT", title: "Revue du site", inviteeIds: all.filter((x) => x !== id.get("Awa Koné")) })).meeting;
    const enter = async (pg: Page) => { await pg.goto(`${BASE}/r/${call.code}`); await pg.getByLabel("Couper la caméra").click(); await pg.getByRole("button", { name: /^(Rejoindre|Démarrer)$/ }).click(); await pg.getByLabel("Lever la main").waitFor(); };
    await enter(a); for (const pg of [m, l, f]) await enter(pg);
    const tab = await m.context().newPage(); await tab.setViewportSize({ width: 1280, height: 720 }); await tab.goto("http://localhost:3997/"); await m.bringToFront(); await m.getByLabel("Partager l'écran").click(); await a.getByText("Écran de Moussa Traoré").waitFor(); await tab.bringToFront();
    await l.getByLabel("Lever la main").click(); for (const pg of [l, f]) await pg.getByLabel("Couper le micro").click();
    await a.getByLabel("Discussion", { exact: true }).click(); for (const [pg, text] of [[l, "Le nouveau bouton est bien plus visible."], [f, "Je partage le lien au client juste après."]] as const) { await pg.getByLabel("Discussion", { exact: true }).click(); await pg.getByLabel("Message à tous").fill(text); await pg.getByLabel("Envoyer").click(); await a.getByText(text).waitFor(); }
    await a.waitForTimeout(3000); await shot(a, "reunion");
  } catch (e) { for (const [i, pg] of browser.contexts().flatMap((c) => c.pages()).entries()) await pg.screenshot({ path: `e2e/shots/capture-echec-${i}.png` }).catch(() => {}); throw e; } finally { await browser.close(); mockup.close(); await db.$disconnect(); }
})().catch((e) => { console.error(e); process.exit(1); });

import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { after, before, test } from "node:test";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { BASE, Client, PASSWORD, invited, owner } from "./client";

/** Parcours réels : serveur Jigi + serveur LiveKit local, caméra et micro simulés par Chromium. */
let browser: Browser, a: Client, m: Client;
const pages: Record<string, Page> = {}, errors: string[] = [];
mkdirSync("e2e/shots", { recursive: true });
const shot = (p: Page, n: string) => p.screenshot({ path: `e2e/shots/${n}.png` });
async function context(name: string, opts: Parameters<Browser["newContext"]>[0] = {}): Promise<[BrowserContext, Page]> {
  const c = await browser.newContext({ locale: "fr-FR", permissions: ["camera", "microphone", "clipboard-write", "clipboard-read"], viewport: { width: 1440, height: 900 }, ...opts }), p = await c.newPage(); p.setDefaultTimeout(12_000);
  p.on("pageerror", (e) => errors.push(`${name}: ${e.message}`)); p.on("console", (x) => { if (x.type() === "error" && /Content Security|Hydration|hydrat/i.test(x.text())) errors.push(`${name}: ${x.text()}`); }); pages[name] = p; return [c, p];
}
async function login(p: Page, c: Client) { await p.goto(`${BASE}/connexion`); await p.getByLabel("Adresse e-mail").fill(c.email); await p.getByLabel("Mot de passe", { exact: true }).fill(PASSWORD); await p.getByRole("button", { name: "Se connecter" }).click(); await p.getByRole("heading", { name: /^Bonjour/ }).waitFor(); }
/** Image réellement reçue : la vidéo a une taille et son temps avance. */
const playing = (p: Page, name: string, timeout = 12_000) => p.waitForFunction((n) => { const v = document.querySelector<HTMLVideoElement>(`[data-testid=tile][data-name="${n}"] video`); return !!v && v.videoWidth > 0 && v.currentTime > 0.3; }, name, { timeout });
before(async () => {
  a = await owner("Awa Koné", "Atelier Sahel"); m = await invited(a, "Moussa Traoré"); await a.ok("PATCH", "/me", { title: "Cheffe de projet" }); await m.ok("PATCH", "/me", { title: "Développeur" });
  browser = await chromium.launch({ args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", "--auto-select-desktop-capture-source=Entire screen"] });
  await Promise.all([context("awa").then(([, p]) => login(p, a)), context("moussa", { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }).then(([, p]) => login(p, m))]);
});
after(async () => { await browser?.close(); });

test("messages : échange, mention, coupure réseau et reprise sans doublon", async () => {
  const { awa, moussa } = pages as Record<string, Page>; await shot(awa!, "accueil");
  await awa!.getByRole("link", { name: "Messages", exact: true }).first().click(); await awa!.getByRole("link", { name: /général/ }).click(); const box = awa!.getByLabel("Écrire un message");
  await box.fill("Bonjour à tous, la démo est prête."); await box.press("Enter"); await awa!.getByText("Bonjour à tous").waitFor();
  await box.pressSequentially("Qu'en penses-tu @Mou"); await awa!.getByRole("button", { name: "Moussa Traoré", exact: true }).click(); await box.press("Enter");
  await moussa!.getByRole("link", { name: /Messages/ }).last().click(); await moussa!.getByRole("link", { name: /général/ }).click(); await moussa!.getByText("@Moussa Traoré").waitFor();
  await moussa!.context().setOffline(true); await moussa!.getByLabel("Écrire un message").fill("Super, je regarde tout de suite."); await moussa!.getByRole("button", { name: "Envoyer" }).click(); await moussa!.getByText("En attente d'envoi").waitFor(); await shot(moussa!, "hors-connexion");
  await moussa!.context().setOffline(false); await awa!.getByText("Super, je regarde").waitFor(); await moussa!.getByText("En attente d'envoi").waitFor({ state: "detached" });
  const row = awa!.getByTestId("message").filter({ hasText: "Super, je regarde" }); assert.equal(await row.count(), 1); await row.hover(); await row.getByLabel("Réagir").click(); await row.getByLabel("Réagir 🎉").click(); await moussa!.getByLabel(/🎉 1/).waitFor();
  await awa!.getByLabel("Membres du canal").click(); await awa!.waitForTimeout(300); await shot(awa!, "messages"); await shot(moussa!, "messages-mobile"); await awa!.getByLabel("Passer au thème sombre").click(); await awa!.waitForTimeout(400); await shot(awa!, "messages-sombre"); await awa!.getByLabel("Passer au thème clair").click();
});

test("appel vidéo dans un canal, invité externe, Jigi Lite, exclusion et fin", async () => {
  const { awa, moussa } = pages as Record<string, Page>;
  await awa!.getByLabel("Appel vidéo").click(); await awa!.waitForURL(/\/r\//); const url = awa!.url(); await awa!.waitForTimeout(700); await shot(awa!, "avant-reunion"); await awa!.getByRole("button", { name: "Rejoindre", exact: true }).or(awa!.getByRole("button", { name: "Démarrer" })).click(); await playing(awa!, "Awa Koné");
  await moussa!.getByRole("alert").getByRole("link", { name: "Rejoindre" }).click(); await moussa!.getByRole("button", { name: "Rejoindre", exact: true }).click();
  await Promise.all([playing(awa!, "Moussa Traoré"), playing(moussa!, "Awa Koné")]);

  const [, guest] = await context("invitée"); await guest.goto(url); await guest.getByLabel("Votre nom").fill("Fatou Cliente"); await guest.getByRole("button", { name: "Rejoindre", exact: true }).click(); await guest.getByText("L'hôte va vous faire entrer").waitFor();
  await awa!.getByText("Fatou Cliente").waitFor(); await shot(awa!, "salle-attente"); await awa!.getByRole("button", { name: "Admettre" }).click(); await Promise.all([playing(guest, "Awa Koné"), playing(guest, "Moussa Traoré"), playing(awa!, "Fatou Cliente")]);
  assert.equal(await guest.getByLabel("Partager l'écran").count(), 0);
  await guest.getByLabel("Lever la main").click(); await awa!.locator('[data-name="Fatou Cliente"]').getByText("Main levée").waitFor();
  await guest.getByLabel("Discussion", { exact: true }).click(); await guest.getByLabel("Message à tous").fill("Vous me voyez ?"); await guest.getByLabel("Envoyer").click(); await awa!.getByLabel("Discussion", { exact: true }).click(); await awa!.getByText("Vous me voyez ?").waitFor(); await awa!.waitForTimeout(400); await shot(awa!, "reunion"); await shot(moussa!, "reunion-mobile"); for (const l of ["Couper le micro", "Quitter"]) { const b = (await moussa!.getByLabel(l).boundingBox())!; assert.ok(b.x >= 0 && b.x + b.width <= 390, `${l} visible en entier`); }
  await awa!.getByLabel("Partager l'écran").click(); await guest.getByText("Écran de Awa Koné").waitFor(); await guest.waitForTimeout(500); await shot(guest, "partage-ecran");
  // Écran entier : jamais son propre retour, qui se répéterait à l'infini.
  await awa!.getByText("Vous partagez votre écran", { exact: true }).waitFor(); assert.equal(await awa!.locator("video.object-contain").count(), 0); await shot(awa!, "mon-partage"); await awa!.getByRole("button", { name: "Arrêter de partager" }).click(); await guest.getByText("Écran de Awa Koné").waitFor({ state: "detached" });
  await moussa!.getByLabel("Réactions").click(); await moussa!.getByLabel("Réagir 👏").click(); await Promise.all([awa!, guest, moussa!].map((p) => p.getByTestId("reaction").filter({ hasText: "👏" }).filter({ hasText: "Moussa Traoré" }).waitFor())); await shot(moussa!, "reaction-mobile"); await awa!.getByTestId("reaction").waitFor({ state: "detached" });
  await moussa!.getByRole("button", { name: "Réactions" }).click(); await moussa!.getByLabel("Discussion", { exact: true }).click(); const box = moussa!.getByLabel("Message à tous"); await box.fill("Bravo !"); await box.evaluate((b: HTMLInputElement) => b.setSelectionRange(5, 5)); await moussa!.getByLabel("Émoticônes").click(); await shot(moussa!, "emoji-mobile"); await moussa!.getByRole("button", { name: "🎉", exact: true }).click(); assert.equal(await box.inputValue(), "Bravo🎉 !"); await moussa!.keyboard.press("Escape"); await moussa!.getByRole("button", { name: "Envoyer" }).click(); await awa!.getByText("Bravo🎉 !").waitFor(); await moussa!.getByLabel("Discussion", { exact: true }).click();

  await moussa!.getByRole("button", { name: /Jigi Lite/ }).click(); await moussa!.getByText("Audio seul").click(); await moussa!.locator('[data-name="Awa Koné"][data-video=off]').waitFor(); await awa!.locator('[data-name="Moussa Traoré"][data-video=off]').waitFor(); await moussa!.getByText(/environ \d/).waitFor(); await shot(moussa!, "jigi-lite"); await moussa!.keyboard.press("Escape");
  await awa!.getByLabel("Participants").click(); await awa!.getByRole("button", { name: "Couper tous les micros" }).waitFor();
  // Pouvoirs de l'hôte : tout couper, réserver puis donner la parole, baisser les mains. Personne n'est jamais rallumé à distance.
  await moussa!.getByLabel("Couper le micro").waitFor(); await awa!.getByRole("button", { name: "Couper tous les micros" }).click(); await Promise.all([moussa!, guest].map(async (p) => { await p.getByText("L'hôte a coupé votre micro.").waitFor(); await p.getByLabel("Activer le micro").waitFor(); })); assert.equal(await awa!.getByLabel("Couper le micro", { exact: true }).count(), 1);
  await moussa!.getByLabel("Activer le micro").click(); await moussa!.getByLabel("Couper le micro").waitFor();
  await awa!.getByLabel("Chacun peut activer son micro").click(); await moussa!.getByText("L'hôte a réservé la parole").waitFor(); await moussa!.getByLabel("Activer le micro").waitFor(); await guest.getByLabel("Activer le micro").click({ force: true }); await guest.waitForTimeout(400); assert.equal(await guest.getByLabel("Couper le micro").count(), 0);
  await awa!.getByLabel("Options pour Fatou Cliente").click(); await shot(awa!, "pouvoirs-hote"); await awa!.getByRole("button", { name: "Donner la parole" }).click(); await guest.getByText("Vous pouvez prendre la parole.").waitFor(); await guest.getByLabel("Activer le micro").click(); await guest.getByLabel("Couper le micro").waitFor();
  await awa!.getByRole("button", { name: "Baisser les mains" }).click(); await guest.locator('[data-name="Fatou Cliente"]').getByText("Main levée").waitFor({ state: "detached" });
  await awa!.getByLabel("Les collègues peuvent partager leur écran").click(); await moussa!.getByLabel("Partager l'écran").waitFor({ state: "detached" }); assert.equal(await awa!.getByLabel("Partager l'écran").count(), 1); await awa!.getByLabel("Les collègues peuvent partager leur écran").click(); await moussa!.getByLabel("Partager l'écran").waitFor();
  await awa!.getByLabel("Options pour Fatou Cliente").click(); await awa!.getByRole("button", { name: "Couper sa caméra" }).click(); await guest.getByText("L'hôte a coupé votre caméra.").waitFor(); await awa!.locator('[data-name="Fatou Cliente"][data-video=off]').waitFor();
  await awa!.getByLabel("Options pour Fatou Cliente").click(); await awa!.getByRole("button", { name: "Exclure" }).click(); await guest.getByText("Vous avez été retiré de la réunion").waitFor(); await guest.goto(url); await guest.getByRole("button", { name: "Rejoindre", exact: true }).click(); await guest.getByText("vous a été refusé").waitFor();
  await awa!.getByLabel("Quitter").click(); await awa!.getByRole("button", { name: "Terminer pour tout le monde" }).click(); await Promise.all([awa!, moussa!].map((p) => p.getByText("La réunion est terminée").waitFor()));
  const t0 = Date.now(); let org = await a.ok("GET", "/organization"); while (org.minutes.used < 3 && Date.now() - t0 < 8000) { await awa!.waitForTimeout(300); org = await a.ok("GET", "/organization"); } assert.ok(org.minutes.used >= 3, `minutes mesurées par les webhooks LiveKit : ${org.minutes.used}`);
  // La discussion reste avec la réunion, pour ses participants seulement ; la salle fermée ne la rend plus.
  const code = url.split("/").pop()!, past = (await m.ok("GET", "/meetings?scope=past")).find((x: { code: string }) => x.code === code); assert.equal(past.messages, 2); const log = await m.ok("GET", `/meetings/${past.id}/messages`); assert.deepEqual(log.map((x: { name: string; text: string; own: boolean }) => [x.name, x.text, x.own]), [["Fatou Cliente", "Vous me voyez ?", false], ["Moussa Traoré", "Bravo🎉 !", true]]);
  const other = await invited(a, "Lina Sow"), foreign = await owner("Paul", "Autre"); for (const c of [other, foreign]) assert.equal((await c.call("GET", `/meetings/${past.id}/messages`)).status, 404); for (const c of [m, new Client()]) assert.equal((await c.call("GET", `/rooms/${code}/messages`)).status, 403);
  assert.equal((await m.call("POST", `/rooms/${code}/messages`, { id: crypto.randomUUID(), body: "trop tard" })).status, 403); assert.equal((await m.call("POST", `/meetings/${past.id}/control`, { action: "mute_all" })).status, 403);
  await moussa!.goto(`${BASE}/reunions`); await moussa!.getByRole("button", { name: "Passées" }).click(); await moussa!.getByRole("button", { name: /Discussion \(2\)/ }).click(); await moussa!.getByText("Vous me voyez ?").waitFor(); await moussa!.waitForTimeout(300); await shot(moussa!, "discussion-gardee"); await moussa!.keyboard.press("Escape");
  // Formulaire sur téléphone : champs de même hauteur, sans débordement.
  await moussa!.getByRole("button", { name: "Planifier" }).click(); await moussa!.waitForTimeout(300); await shot(moussa!, "planifier-mobile"); const sizes = await moussa!.locator('dialog [name=start], dialog [name=duration], dialog [name=title]').evaluateAll((l) => l.map((e) => { const b = e.getBoundingClientRect(), d = e.closest("dialog")!.getBoundingClientRect(); return [Math.round(b.height), b.right <= d.right]; })); assert.deepEqual(sizes, [[46, true], [46, true], [46, true]]); await moussa!.keyboard.press("Escape");
});

test("planifier, contacts, paramètres, et navigation au clavier", async () => {
  const { awa } = pages as Record<string, Page>; await awa!.goto(`${BASE}/reunions`); await awa!.getByRole("button", { name: "Planifier" }).click(); await awa!.getByLabel("Sujet").fill("Daily produit"); await awa!.getByLabel("Moussa Traoré").check(); await shot(awa!, "planifier"); await awa!.getByRole("button", { name: "Planifier" }).last().click(); await awa!.getByRole("button", { name: "Terminé" }).click(); await awa!.getByText("Daily produit").waitFor(); await shot(awa!, "reunions");
  await awa!.goto(`${BASE}/contacts`); await awa!.getByText("Développeur").waitFor(); await awa!.getByRole("button", { name: "Inviter" }).click(); await awa!.getByLabel("Adresse e-mail").fill("nouveau@exemple.test"); await awa!.getByRole("button", { name: "Créer l'invitation" }).click(); assert.match(await awa!.getByLabel("Lien d'invitation").inputValue(), /\/invitation\/[\w-]{43}$/); await awa!.keyboard.press("Escape"); await awa!.getByText("nouveau@exemple.test").waitFor(); await shot(awa!, "contacts");
  await awa!.goto(`${BASE}/parametres`); await awa!.getByText("Minutes-participants ce mois-ci").waitFor(); await shot(awa!, "parametres");
  await awa!.goto(BASE); await awa!.getByText("Daily produit").waitFor(); await shot(awa!, "accueil"); await awa!.keyboard.press("Control+k"); await awa!.keyboard.type("démo"); await awa!.getByText("la démo est prête").waitFor();
  await pages.moussa!.goto(BASE); await pages.moussa!.getByText("Daily produit").waitFor(); await shot(pages.moussa!, "accueil-mobile");
  assert.deepEqual(errors, []);
});

test("flou d'arrière-plan : aperçu, envoi flouté, arrêt en réunion, aucun service extérieur", async () => {
  const { awa, moussa } = pages as Record<string, Page>, out: string[] = []; awa!.on("request", (r) => { if (!/^(blob|data):/.test(r.url()) && !["localhost", "127.0.0.1"].includes(new URL(r.url()).hostname)) out.push(r.url()); });
  const { meeting } = await a.ok("POST", "/meetings", { kind: "INSTANT", inviteeIds: [(await m.ok("GET", "/me")).membershipId] }); await awa!.goto(`${BASE}/r/${meeting.code}`); const box = awa!.getByLabel("Flouter l'arrière-plan"); await box.check(); await awa!.getByText("Préparation du flou…").waitFor({ state: "detached", timeout: 40_000 }); assert.equal(await box.isChecked(), true); await awa!.waitForFunction(() => { const v = document.querySelector("video"); return !!v && v.videoWidth > 0; }); await shot(awa!, "flou-avant");
  await awa!.getByRole("button", { name: /^(Démarrer|Rejoindre)$/ }).click(); await moussa!.goto(`${BASE}/r/${meeting.code}`); await moussa!.getByRole("button", { name: /^(Démarrer|Rejoindre)$/ }).click(); await playing(moussa!, "Awa Koné", 45_000); await shot(awa!, "flou"); const btn = awa!.getByLabel("Flouter l'arrière-plan");
  // Rendu logiciel ici : l'appareil peut être jugé trop lent, le flou s'arrête alors avec une explication.
  if ((await btn.getAttribute("aria-pressed")) === "true") await btn.click().catch(() => {}); await awa!.locator('[aria-label="Flouter l\'arrière-plan"][aria-pressed=false]').waitFor({ timeout: 20_000 }); await playing(moussa!, "Awa Koné"); await awa!.getByLabel("Couper la caméra").click(); await moussa!.locator('[data-name="Awa Koné"][data-video=off]').waitFor(); await awa!.getByLabel("Activer la caméra").click(); await playing(moussa!, "Awa Koné");
  assert.deepEqual(out, []); assert.deepEqual(errors, []); await awa!.getByLabel("Quitter").click(); await awa!.getByRole("button", { name: "Terminer pour tout le monde" }).click();
});

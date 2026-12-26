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
const playing = (p: Page, name: string) => p.waitForFunction((n) => { const v = document.querySelector<HTMLVideoElement>(`[data-testid=tile][data-name="${n}"] video`); return !!v && v.videoWidth > 0 && v.currentTime > 0.3; }, name);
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
  await awa!.getByLabel("Partager l'écran").click(); await guest.getByText("Écran de Awa Koné").waitFor(); await guest.waitForTimeout(500); await shot(guest, "partage-ecran"); await awa!.getByLabel("Arrêter le partage").click();

  await moussa!.getByRole("button", { name: /Jigi Lite/ }).click(); await moussa!.getByText("Audio seul").click(); await moussa!.locator('[data-name="Awa Koné"][data-video=off]').waitFor(); await awa!.locator('[data-name="Moussa Traoré"][data-video=off]').waitFor(); await moussa!.getByText(/environ \d/).waitFor(); await shot(moussa!, "jigi-lite"); await moussa!.keyboard.press("Escape");
  await awa!.getByLabel("Participants").click(); await awa!.getByLabel("Exclure Fatou Cliente").click(); await guest.getByText("Vous avez été retiré de la réunion").waitFor(); await guest.goto(url); await guest.getByRole("button", { name: "Rejoindre", exact: true }).click(); await guest.getByText("vous a été refusé").waitFor();
  await awa!.getByLabel("Quitter").click(); await awa!.getByRole("button", { name: "Terminer pour tout le monde" }).click(); await Promise.all([awa!, moussa!].map((p) => p.getByText("La réunion est terminée").waitFor()));
  const t0 = Date.now(); let org = await a.ok("GET", "/organization"); while (org.minutes.used < 3 && Date.now() - t0 < 8000) { await awa!.waitForTimeout(300); org = await a.ok("GET", "/organization"); } assert.ok(org.minutes.used >= 3, `minutes mesurées par les webhooks LiveKit : ${org.minutes.used}`);
});

test("planifier, contacts, paramètres, et navigation au clavier", async () => {
  const { awa } = pages as Record<string, Page>; await awa!.goto(`${BASE}/reunions`); await awa!.getByRole("button", { name: "Planifier" }).click(); await awa!.getByLabel("Sujet").fill("Daily produit"); await awa!.getByLabel("Moussa Traoré").check(); await shot(awa!, "planifier"); await awa!.getByRole("button", { name: "Planifier" }).last().click(); await awa!.getByRole("button", { name: "Terminé" }).click(); await awa!.getByText("Daily produit").waitFor(); await shot(awa!, "reunions");
  await awa!.goto(`${BASE}/contacts`); await awa!.getByText("Développeur").waitFor(); await awa!.getByRole("button", { name: "Inviter" }).click(); await awa!.getByLabel("Adresse e-mail").fill("nouveau@exemple.test"); await awa!.getByRole("button", { name: "Créer l'invitation" }).click(); assert.match(await awa!.getByLabel("Lien d'invitation").inputValue(), /\/invitation\/[\w-]{43}$/); await awa!.keyboard.press("Escape"); await awa!.getByText("nouveau@exemple.test").waitFor(); await shot(awa!, "contacts");
  await awa!.goto(`${BASE}/parametres`); await awa!.getByText("Minutes-participants ce mois-ci").waitFor(); await shot(awa!, "parametres");
  await awa!.goto(BASE); await awa!.getByText("Daily produit").waitFor(); await shot(awa!, "accueil"); await awa!.keyboard.press("Control+k"); await awa!.keyboard.type("démo"); await awa!.getByText("la démo est prête").waitFor();
  await pages.moussa!.goto(BASE); await pages.moussa!.getByText("Daily produit").waitFor(); await shot(pages.moussa!, "accueil-mobile");
  assert.deepEqual(errors, []);
});

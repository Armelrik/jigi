import assert from "node:assert/strict";
import { createServer } from "node:http";
import { after, before, test } from "node:test";
import { chromium, type Browser, type Page } from "playwright";
import { BASE, Client, PASSWORD, invited, owner } from "./client";

/** Partage d'écran avec son : le collègue reçoit réellement le son de l'onglet partagé, micro coupé. */
let a: Client, m: Client, browser: Browser;
const demo = createServer((_q, r) => { r.setHeader("content-type", "text/html; charset=utf-8"); r.end("<title>Video Demo</title><h1>Démo</h1><script>const c=new AudioContext(),o=c.createOscillator();o.connect(c.destination);o.start()</script>"); });
before(async () => {
  await new Promise<void>((ok) => demo.listen(3998, ok)); a = await owner(); m = await invited(a, "Moussa Traoré");
  browser = await chromium.launch({ channel: "chromium", ignoreDefaultArgs: ["--mute-audio"], args: ["--use-fake-device-for-media-stream", "--auto-select-tab-capture-source-by-title=Video Demo", "--autoplay-policy=no-user-gesture-required"] });
});
after(async () => { await browser?.close(); demo.close(); });
async function enter(c: Client, url: string): Promise<Page> {
  const ctx = await browser.newContext({ locale: "fr-FR", permissions: ["camera", "microphone"], viewport: { width: 1280, height: 800 } });
  await ctx.addInitScript({ content: "window.pcs=[];const P=window.RTCPeerConnection;window.RTCPeerConnection=class extends P{constructor(...a){super(...a);window.pcs.push(this)}}" });
  const p = await ctx.newPage(); p.setDefaultTimeout(15_000); await p.goto(`${BASE}/connexion`); await p.getByLabel("Adresse e-mail").fill(c.email); await p.getByLabel("Mot de passe", { exact: true }).fill(PASSWORD); await p.getByRole("button", { name: "Se connecter" }).click(); await p.getByRole("heading", { name: /^Bonjour/ }).waitFor();
  await p.goto(url); await p.getByLabel("Couper le micro").click(); await p.getByRole("button", { name: /^(Rejoindre|Démarrer)$/ }).click(); await p.getByLabel("Lever la main").waitFor(); return p;
}
/** Énergie sonore reçue, d'après le navigateur. */
const energy = (p: Page) => p.evaluate(async () => { let n = 0; if (!(window as unknown as { pcs: unknown[] }).pcs.length) return -1; for (const pc of (window as unknown as { pcs: RTCPeerConnection[] }).pcs) (await pc.getStats()).forEach((s: { type: string; kind?: string; totalAudioEnergy?: number }) => { if (s.type === "inbound-rtp" && s.kind === "audio") n += s.totalAudioEnergy ?? 0; }); return n; });

test("le son de l'onglet partagé arrive chez le collègue, puis s'arrête avec le partage", async () => {
  const { meeting } = await a.ok("POST", "/meetings", { kind: "INSTANT", inviteeIds: [(await m.ok("GET", "/me")).membershipId] }), url = `${BASE}/r/${meeting.code}`, pa = await enter(a, url), pm = await enter(m, url), tab = await pa.context().newPage(); await tab.goto("http://localhost:3998/"); await pa.bringToFront();
  const before = await energy(pm); assert.ok(before >= 0 && before < 1e-6, `silence avant le partage : ${before}`);
  await pa.getByLabel("Partager l'écran").click(); await pm.getByText("Écran de Awa Koné · avec le son").waitFor(); await pa.getByText("Votre écran · avec le son").waitFor();
  let heard = 0; for (let i = 0; i < 30 && heard < 0.01; i++) { await pm.waitForTimeout(300); heard = await energy(pm); } assert.ok(heard >= 0.01, `son reçu : ${heard}`); // L'image aussi : la page partagée est blanche.
  await pm.waitForFunction(() => [...document.querySelectorAll("video")].some((v) => { if (!v.videoWidth || !v.className.includes("object-contain")) return false; const c = document.createElement("canvas"); c.width = c.height = 8; const g = c.getContext("2d")!; g.drawImage(v, 0, 0, 8, 8); return g.getImageData(4, 4, 1, 1).data[0]! > 200; })); await pm.screenshot({ path: "e2e/shots/partage-son.png" });
  await pa.getByLabel("Arrêter le partage").click(); await pm.getByText("Écran de Awa Koné").waitFor({ state: "detached" });
});

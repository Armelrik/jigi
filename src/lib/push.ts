import { api } from "./api";
import { t } from "@/lib/i18n";
/** Abonnement de cet appareil aux notifications. Le choix est mémorisé par personne : un autre compte ne l'hérite pas. */
const FLAG = "jigi-push";
const flag = (v?: string | null) => { try { if (v === undefined) return localStorage.getItem(FLAG); if (v === null) localStorage.removeItem(FLAG); else localStorage.setItem(FLAG, v); } catch { /* stockage refusé */ } return null; };
export const pushSupported = () => typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
/** Sur iPhone et iPad, les notifications n'existent que pour l'application ajoutée à l'écran d'accueil. */
export const needsInstall = () => typeof window !== "undefined" && !pushSupported() && /iPhone|iPad|Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1;
const bytes = (b64: string) => Uint8Array.from(atob(b64.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

const current = async () => (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription() ?? null;
export const pushEnabled = async (userId: string) => pushSupported() && Notification.permission === "granted" && flag() === userId && !!(await current());

export async function enablePush(userId: string, publicKey: string): Promise<PushSubscription> {
  if ((await Notification.requestPermission()) !== "granted") throw new Error(t("Votre navigateur bloque les notifications de Jigi. Autorisez-les dans les réglages du site, puis réessayez."));
  const reg = await navigator.serviceWorker.ready, key = bytes(publicKey);
  let sub = await reg.pushManager.getSubscription();
  const old = sub?.options.applicationServerKey;
  if (sub && old && String(new Uint8Array(old)) !== String(key)) { await sub.unsubscribe(); sub = null; }
  sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  await api("/push", "POST", { endpoint: sub.endpoint, keys: sub.toJSON().keys });
  flag(userId);
  return sub;
}
export async function disablePush(keepChoice = false) {
  if (!keepChoice) flag(null);
  if (!pushSupported()) return;
  const sub = await current();
  if (!sub) return;
  await api("/push", "DELETE", { endpoint: sub.endpoint }).catch(() => {});
  await sub.unsubscribe();
}
/** À l'ouverture : renouvelle l'abonnement de cette personne, ou retire celui laissé par une autre. */
export async function syncPush(userId: string) {
  if (!pushSupported() || Notification.permission !== "granted") return;
  if (flag() !== userId) return void (await disablePush(true));
  const { publicKey } = await api<{ publicKey: string | null }>("/push");
  if (publicKey) await enablePush(userId, publicKey);
}
export async function testPush() {
  const sub = await current();
  return !!sub && (await api<{ sent: boolean }>("/push/test", "POST", { endpoint: sub.endpoint })).sent;
}

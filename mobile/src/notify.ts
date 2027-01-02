import * as Notifications from "expo-notifications";
import * as SecureStore from "expo-secure-store";
import { useEffect } from "react";
import { AppState, Linking, Platform } from "react-native";
import { api } from "@/api";
import { t } from "@/i18n";
import { ANSWER, REFUSE, TASK } from "@/notify-task";

export interface NotifyPrefs { /** Le serveur sait joindre les téléphones Android. */ android?: boolean; notify: "ALL" | "DIRECT" | "NONE"; preview: boolean }
/** Choix fait sur ce téléphone : la personne qui l'a activé. Un autre compte n'en hérite pas. */
const FLAG = "jigi-notifications";
export const supported = Platform.OS === "android";

/** Un canal par usage : la personne peut couper l'un sans l'autre dans les réglages d'Android. Un canal créé ne change plus de son. */
async function prepare() {
  const { AndroidImportance: I, AndroidNotificationVisibility: V } = Notifications;
  await Notifications.setNotificationChannelAsync("appels", { name: t("Appels"), importance: I.MAX, sound: "sonnerie.ogg", enableVibrate: true, vibrationPattern: [0, ...Array.from({ length: 14 }, () => [900, 1100]).flat()], lockscreenVisibility: V.PUBLIC, audioAttributes: { usage: Notifications.AndroidAudioUsage.NOTIFICATION_RINGTONE, contentType: Notifications.AndroidAudioContentType.SONIFICATION, flags: { enforceAudibility: false, requestHardwareAudioVideoSynchronization: false } } });
  await Notifications.setNotificationChannelAsync("messages", { name: t("Messages et réunions"), importance: I.HIGH, vibrationPattern: [0, 250, 150, 250], lockscreenVisibility: V.PUBLIC });
  await Notifications.setNotificationChannelAsync("manques", { name: t("Appels manqués"), importance: I.DEFAULT, sound: null, enableVibrate: false, lockscreenVisibility: V.PUBLIC });
  await Notifications.setNotificationCategoryAsync("appel", [{ identifier: ANSWER, buttonTitle: t("Répondre") }, { identifier: REFUSE, buttonTitle: t("Refuser"), options: { opensAppToForeground: false } }]);
  await Notifications.registerTaskAsync(TASK);
}
async function register(userId: string) {
  await prepare();
  const { data } = await Notifications.getDevicePushTokenAsync();
  await api("/push", "POST", { token: data });
  await SecureStore.setItemAsync(FLAG, userId);
}
/** Activées sur ce téléphone, par cette personne, et toujours permises par Android. */
export const isOn = async (userId: string) => supported && (await SecureStore.getItemAsync(FLAG)) === userId && (await Notifications.getPermissionsAsync()).granted;
/** Renvoie false si Android refuse : seuls ses réglages peuvent alors changer la réponse. */
export async function turnOn(userId: string): Promise<boolean> {
  await prepare(); // Android n'affiche sa question que si un canal existe
  const p = await Notifications.requestPermissionsAsync();
  if (!p.granted) { if (!p.canAskAgain) await Linking.openSettings(); return false; }
  await register(userId); return true;
}
export async function turnOff() {
  await SecureStore.deleteItemAsync(FLAG);
  const { data } = await Notifications.getDevicePushTokenAsync();
  await api("/push", "DELETE", { endpoint: `fcm:${data}` });
}
export const tryOut = async () => (await api<{ sent: boolean }>("/push/test", "POST", { endpoint: `fcm:${(await Notifications.getDevicePushTokenAsync()).data}` })).sent;

/** Conversation affichée : ses messages n'alertent pas. */
let viewing: string | null = null;
export function useViewing(id: string) { useEffect(() => { viewing = id; void clear(id); return () => { viewing = null; }; }, [id]); }
export const clear = async (tag: string) => { if (supported) await Notifications.dismissNotificationAsync(tag).catch(() => {}); };

Notifications.setNotificationHandler({ handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }) });
interface Extra { url?: string; tag?: string; mode?: "alert" | "ring" | "missed"; stop?: string }
/** Renouvelle l'adresse de ce téléphone à l'ouverture, et montre ce qui arrive pendant que l'application est affichée. */
export function useNotifications(userId: string | undefined) {
  useEffect(() => {
    if (!supported || !userId) return;
    const renew = () => void isOn(userId).then((on) => (on ? register(userId) : undefined)).catch(() => {});
    renew();
    const token = Notifications.addPushTokenListener(renew);
    // Application au premier plan : Android laisse l'application afficher elle-même ce qu'elle reçoit.
    const got = Notifications.addNotificationReceivedListener(({ request: { trigger, content } }) => {
      const x = (content.data ?? {}) as Extra;
      if (!trigger || !("type" in trigger) || trigger.type !== "push" || AppState.currentState !== "active") return;
      if (x.stop) return void clear(x.stop);
      if (!content.title || !x.tag || (x.mode === "alert" && x.tag === viewing)) return;
      void Notifications.scheduleNotificationAsync({ identifier: x.tag, content: { title: content.title, body: content.body, data: { ...x }, categoryIdentifier: x.mode === "ring" ? "appel" : undefined }, trigger: { channelId: x.mode === "ring" ? "appels" : x.mode === "missed" ? "manques" : "messages" } }).catch(() => {});
    });
    return () => { token.remove(); got.remove(); };
  }, [userId]);
}

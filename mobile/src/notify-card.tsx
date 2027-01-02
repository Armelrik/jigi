import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { Pressable, View } from "react-native";
import { api } from "@/api";
import { isOn, supported, type NotifyPrefs } from "@/notify";
import { useSession } from "@/session";
import { BRAND, T, useColors } from "@/ui";
import { t } from "@/i18n";

/** Accueil : invitation à activer la sonnerie, puis simple lien vers les réglages. */
export function NotificationCard() {
  const { me } = useSession(), c = useColors(), router = useRouter(), id = me?.user.id ?? "", [state, setState] = useState<"none" | "off" | "on">("none");
  useFocusEffect(useCallback(() => { if (!supported) return; let live = true; void Promise.all([api<NotifyPrefs>("/push"), isOn(id)]).then(([p, on]) => { if (live) setState(on ? "on" : p.android ? "off" : "none"); }, () => {}); return () => { live = false; }; }, [id]));
  if (state === "none") return null;
  const open = () => router.push("/notifications");
  if (state === "on") return <T style={{ color: c.link, marginTop: 24, textAlign: "center" }} accessibilityRole="button" onPress={open}>{t("Notifications et sonnerie")}</T>;
  return <Pressable accessibilityRole="button" onPress={open} style={{ flexDirection: "row", alignItems: "center", gap: 12, padding: 14, borderRadius: 14, borderWidth: 1, borderColor: BRAND, backgroundColor: c.surface }}><Ionicons name="notifications-outline" size={24} color={c.link} /><View style={{ flex: 1 }}><T bold>{t("Ne ratez plus un appel")}</T><T soft size={13}>{t("Activez la sonnerie et les notifications.")}</T></View><Ionicons name="chevron-forward" size={18} color={c.soft} /></Pressable>;
}

import { useCallback, useEffect, useState } from "react";
import { AppState, Linking, Pressable, ScrollView, Switch, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { api } from "@/api";
import { isOn, supported, tryOut, turnOff, turnOn, type NotifyPrefs } from "@/notify";
import { useSession } from "@/session";
import { BRAND, Button, Notice, T, useColors } from "@/ui";
import { t } from "@/i18n";

export default function NotificationScreen() {
  const { me } = useSession(), c = useColors(), id = me?.user.id ?? "", [prefs, setPrefs] = useState<NotifyPrefs | null>(null), [on, setOn] = useState<boolean | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState(""), [msg, setMsg] = useState("");
  const look = useCallback(() => void isOn(id).then(setOn, () => setOn(false)), [id]);
  useEffect(() => { look(); void api<NotifyPrefs>("/push").then(setPrefs, (e: Error) => setError(e.message)); const s = AppState.addEventListener("change", look); return () => s.remove(); }, [look]);
  const run = async (fn: () => Promise<string>) => { setBusy(true); setError(""); setMsg(""); try { setMsg(await fn()); } catch (e) { setError((e as Error).message); } look(); setBusy(false); };
  const save = (p: Partial<NotifyPrefs>) => run(async () => { await api("/push", "PATCH", p); setPrefs((x) => x && { ...x, ...p }); return t("Enregistré."); });
  const box = { backgroundColor: c.surface, borderRadius: 14, borderWidth: 1, borderColor: c.line, padding: 16, gap: 12 } as const;
  const levels = [["DIRECT", t("Discussions privées, mentions, appels et réunions")], ["ALL", t("Tous les messages")], ["NONE", t("Rien")]] as const;
  return <ScrollView contentContainerStyle={{ padding: 16, gap: 14 }}>
    {!!error && <Notice>{error}</Notice>}
    {prefs && (!supported || !prefs.android ? <View style={box}><T>{t("Les notifications ne sont pas encore disponibles sur ce serveur.")}</T></View> : <>
      <View style={box}>
        <T>{on ? t("Ce téléphone sonne pour les appels et vous prévient des messages, même quand Jigi est fermé.") : t("Faites sonner ce téléphone pour les appels, et soyez prévenu des messages même quand Jigi est fermé.")}</T>
        {on === null ? null : on ? <><Button tone="soft" title={t("Envoyer un essai")} disabled={busy} onPress={() => void run(async () => { if (!(await tryOut())) throw new Error(t("L'essai n'est pas parti. Désactivez puis réactivez les notifications.")); return t("Essai envoyé."); })} /><Button tone="soft" title={t("Désactiver sur ce téléphone")} disabled={busy} onPress={() => void run(async () => { await turnOff(); return t("Désactivées sur ce téléphone."); })} /></>
          : <Button title={t("Activer sur ce téléphone")} disabled={busy} onPress={() => void run(async () => ((await turnOn(id)) ? t("Activées sur ce téléphone.") : t("Autorisez les notifications de Jigi dans les réglages d'Android.")))} />}
        {!!msg && <T soft accessibilityLiveRegion="polite">{msg}</T>}
      </View>
      <View style={box} accessibilityRole="radiogroup"><T bold>{t("Me prévenir pour")}</T>
        {levels.map(([v, label]) => <Pressable key={v} accessibilityRole="radio" accessibilityState={{ checked: prefs.notify === v }} disabled={busy} onPress={() => void save({ notify: v })} style={{ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 44 }}><Ionicons name={prefs.notify === v ? "radio-button-on" : "radio-button-off"} size={22} color={prefs.notify === v ? c.link : c.soft} /><T style={{ flex: 1 }}>{label}</T></Pressable>)}
        <T soft size={13}>{t("« Ne pas déranger » coupe toutes les notifications. Ce choix vaut pour l'espace actif.")}</T>
      </View>
      <View style={{ ...box, flexDirection: "row", alignItems: "center" }}><View style={{ flex: 1 }}><T>{t("Afficher le texte des messages et le titre des réunions")}</T><T soft size={13}>{t("Ils seront lisibles sur l'écran verrouillé.")}</T></View><Switch accessibilityLabel={t("Afficher le texte des messages et le titre des réunions")} value={prefs.preview} disabled={busy} onValueChange={(v) => void save({ preview: v })} trackColor={{ true: BRAND }} /></View>
      {on && <View style={box}><T bold>{t("Le téléphone ne sonne pas ?")}</T><T soft>{t("Certains téléphones (Tecno, Infinix, itel, Xiaomi, Samsung…) endorment les applications. Dans les réglages de Jigi, autorisez le démarrage automatique et l'utilisation de la batterie sans restriction.")}</T><Button tone="soft" title={t("Ouvrir les réglages de Jigi")} onPress={() => void Linking.openSettings()} /></View>}
    </>)}
  </ScrollView>;
}

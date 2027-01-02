import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { ActivityIndicator, Alert, Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { pending } from "@/field";
import { t } from "@/i18n";
import { startKudi } from "@/kudi";
import { outbox } from "@/outbox";
import { useSession } from "@/session";
import { Sheet, SheetRow } from "@/sheet";
import { Notice, T, useColors } from "@/ui";

/** Les envois en attente appartiennent à la société affichée : on prévient avant de les perdre. */
export function guarded(go: () => void) {
  if (!pending().length && !outbox().length) return go();
  Alert.alert(t("Des envois attendent encore"), t("Les messages et rapports pas encore envoyés seront effacés si vous changez de société."), [{ text: t("Annuler"), style: "cancel" }, { text: t("Changer quand même"), style: "destructive", onPress: go }]);
}
/** Société affichée en haut de l'accueil ; la toucher permet d'en changer. */
export function SpaceButton() {
  const { me, switchTo } = useSession(), c = useColors(), [open, setOpen] = useState(false);
  if (!me) return null;
  if (me.orgs.length < 2 && !me.org.kudi) return <T soft>{me.org.name}</T>;
  const fail = (e: Error) => Alert.alert(t("Une erreur est survenue."), e.message);
  return <>
    <Pressable accessibilityRole="button" accessibilityLabel={`${me.org.name}. ${t("Changer de société")}`} onPress={() => setOpen(true)} style={{ flexDirection: "row", alignItems: "center", gap: 6, minHeight: 44 }}><Ionicons name="business-outline" size={18} color={c.link} /><T style={{ color: c.link, flexShrink: 1 }} numberOfLines={1}>{me.org.name}</T><Ionicons name="chevron-down" size={16} color={c.link} /></Pressable>
    <Sheet title={t("Changer de société")} open={open} onClose={() => setOpen(false)}>
      {me.orgs.map((o) => <SheetRow key={o.id} icon={o.id === me.org.id ? "checkmark-circle" : "business-outline"} label={o.name} onPress={() => { setOpen(false); if (o.id !== me.org.id) guarded(() => void switchTo(o.id).catch(fail)); }} />)}
      {me.org.kudi && <SheetRow icon="add-circle-outline" label={t("Autre société de Kudi")} onPress={() => { setOpen(false); guarded(() => void startKudi().catch(fail)); }} />}
    </Sheet></>;
}
/** Après une connexion par mot de passe, quand la personne appartient à plusieurs sociétés. */
export function ChooseSpace() {
  const { me, switchTo, logout } = useSession(), c = useColors(), inset = useSafeAreaInsets(), [busy, setBusy] = useState(""), [error, setError] = useState("");
  const go = async (id: string) => { setBusy(id); setError(""); try { await switchTo(id); } catch (e) { setError((e as Error).message); setBusy(""); } };
  return <ScrollView style={{ backgroundColor: c.canvas }} contentContainerStyle={{ flexGrow: 1, justifyContent: "center", padding: 24, paddingTop: inset.top + 24, gap: 12 }}>
    <T size={26} bold accessibilityRole="header">{t("Dans quelle société ?")}</T><T soft>{t("Vous pourrez en changer depuis l'accueil.")}</T>
    {me?.orgs.map((o) => <Pressable key={o.id} accessibilityRole="button" accessibilityLabel={o.name} disabled={!!busy} onPress={() => void go(o.id)} style={{ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 60, paddingHorizontal: 16, borderRadius: 14, borderWidth: 1, borderColor: c.line, backgroundColor: c.surface, opacity: busy && busy !== o.id ? 0.5 : 1 }}><Ionicons name="business-outline" size={22} color={c.link} /><T bold size={16} style={{ flex: 1 }}>{o.name}</T>{busy === o.id ? <ActivityIndicator color={c.link} /> : <Ionicons name="chevron-forward" size={18} color={c.soft} />}</Pressable>)}
    {!!error && <Notice>{error}</Notice>}
    <T style={{ color: c.link, marginTop: 12, textAlign: "center" }} accessibilityRole="button" onPress={() => void logout()}>{t("Se déconnecter")}</T>
  </ScrollView>;
}

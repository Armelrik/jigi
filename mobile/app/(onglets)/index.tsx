import { useRouter } from "expo-router";
import { Alert, RefreshControl, ScrollView, View } from "react-native";
import type { ActionDto, MeetingDto } from "../../../src/lib/types";
import { api } from "@/api";
import { PendingAnnouncements } from "@/announce";
import { ActionCard } from "@/action";
import { usePending } from "@/field";
import { startMeeting } from "@/call";
import { NotificationCard } from "@/notify-card";
import { MeetingCard } from "@/meeting";
import { useSession } from "@/session";
import { SpaceButton } from "@/space";
import { Button, Notice, T, useColors } from "@/ui";
import { usePoll } from "@/use-poll";
import { lang, t } from "@/i18n";

export default function Home() {
  const { me, logout, reload } = useSession(), c = useColors(), router = useRouter(), m = usePoll<MeetingDto[]>("/meetings", 30_000), a = usePoll<ActionDto[]>("/actions", 60_000);
  const waiting = usePending().length;
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 14 }} refreshControl={<RefreshControl refreshing={m.busy} onRefresh={() => { void m.refresh(); void a.load(); }} />}>
      <View><T size={26} bold>{t("Bonjour")} {me?.user.name.split(" ")[0]},</T><SpaceButton /></View>
      <Button title={t("Nouvelle réunion")} onPress={() => void startMeeting({ kind: "INSTANT" })} />
      <Button tone="soft" title={t("Planifier une réunion")} onPress={() => router.push("/planifier")} />
      <Button tone="soft" title={waiting ? t`Rapport de terrain (${waiting} en attente)` : t("Rapport de terrain")} onPress={() => router.push("/terrain")} />
      <NotificationCard />
      <PendingAnnouncements />
      <T size={18} bold style={{ marginTop: 10 }}>{t("Réunions à venir")}</T>
      {!!m.error && <Notice>{m.error}</Notice>}
      {m.data?.slice(0, 5).map((x) => <MeetingCard key={x.id} m={x} day onChange={() => void m.load()} />)}
      {m.data?.length === 0 && <T soft>{t("Rien de prévu.")}</T>}
      <Button tone="soft" title={t("Réunions passées et comptes rendus")} onPress={() => router.push("/reunions")} />
      {!!a.data?.length && <T size={18} bold style={{ marginTop: 10 }}>{t("Mes actions")}</T>}
      {a.data?.map((x) => <ActionCard key={x.id} a={x} onChange={() => void a.load()} />)}
      <T style={{ color: c.link, marginTop: 24, textAlign: "center" }} accessibilityRole="button" accessibilityLanguage={lang() === "en" ? "fr" : "en"} onPress={() => void api("/me", "PATCH", { locale: lang() === "en" ? "fr" : "en" }).then(reload).catch((e: Error) => Alert.alert(t("Une erreur est survenue."), e.message))}>{lang() === "en" ? "Passer en français" : "Switch to English"}</T>
      <T style={{ color: c.link, marginTop: 24, textAlign: "center" }} accessibilityRole="button" onPress={() => Alert.alert(t("Se déconnecter ?"), t("Les messages et rapports pas encore envoyés seront effacés de ce téléphone."), [{ text: t("Annuler"), style: "cancel" }, { text: t("Se déconnecter"), style: "destructive", onPress: () => void logout() }])}>{t("Se déconnecter")}</T>
    </ScrollView>
  );
}

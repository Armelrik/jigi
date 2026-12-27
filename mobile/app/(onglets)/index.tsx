import { useRouter } from "expo-router";
import { Alert, RefreshControl, ScrollView, View } from "react-native";
import type { ActionDto, MeetingDto } from "../../../src/lib/types";
import { api } from "@/api";
import { ActionCard } from "@/action";
import { openRoom, startMeeting } from "@/call";
import { dayLabel, time } from "@/format";
import { useSession } from "@/session";
import { Button, Notice, T, useColors } from "@/ui";
import { usePoll } from "@/use-poll";
import { lang, t } from "@/i18n";

export default function Home() {
  const { me, logout, reload } = useSession(), c = useColors(), router = useRouter(), m = usePoll<MeetingDto[]>("/meetings", 30_000), a = usePoll<ActionDto[]>("/actions", 60_000);
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 14 }} refreshControl={<RefreshControl refreshing={m.busy} onRefresh={() => { void m.refresh(); void a.load(); }} />}>
      <View><T size={26} bold>{t("Bonjour")} {me?.user.name.split(" ")[0]},</T><T soft>{me?.org.name}</T></View>
      <Button title={t("Nouvelle réunion")} onPress={() => void startMeeting({ kind: "INSTANT" })} />
      <T size={18} bold style={{ marginTop: 10 }}>{t("Réunions à venir")}</T>
      {!!m.error && <Notice>{m.error}</Notice>}
      {m.data?.map((x) => (
        <View key={x.id} style={{ backgroundColor: c.surface, borderColor: c.line, borderWidth: 1, borderRadius: 14, padding: 14, gap: 10 }}>
          <View><T bold>{x.title}</T><T soft size={13}>{dayLabel(x.startAt)} · {time(x.startAt)} · {x.durationMin}{" "}{t("min")}{x.state === "LIVE" ? ` · ${t("En cours")}` : ""}</T></View>
          <Button tone={x.state === "LIVE" ? "primary" : "soft"} title={x.isHost && x.state !== "LIVE" ? t("Démarrer") : t("Rejoindre")} onPress={() => void openRoom(x.code)} />
        </View>
      ))}
      {m.data?.length === 0 && <T soft>{t("Rien de prévu.")}</T>}
      <Button tone="soft" title={t("Réunions passées et comptes rendus")} onPress={() => router.push("/reunions")} />
      {!!a.data?.length && <T size={18} bold style={{ marginTop: 10 }}>{t("Mes actions")}</T>}
      {a.data?.map((x) => <ActionCard key={x.id} a={x} onChange={() => void a.load()} />)}
      <T style={{ color: c.link, marginTop: 24, textAlign: "center" }} accessibilityRole="button" accessibilityLanguage={lang() === "en" ? "fr" : "en"} onPress={() => void api("/me", "PATCH", { locale: lang() === "en" ? "fr" : "en" }).then(reload).catch((e: Error) => Alert.alert(t("Une erreur est survenue."), e.message))}>{lang() === "en" ? "Passer en français" : "Switch to English"}</T>
      <T style={{ color: c.link, marginTop: 24, textAlign: "center" }} accessibilityRole="button" onPress={() => Alert.alert(t("Se déconnecter ?"), t("Les messages pas encore envoyés seront effacés de ce téléphone."), [{ text: t("Annuler"), style: "cancel" }, { text: t("Se déconnecter"), style: "destructive", onPress: () => void logout() }])}>{t("Se déconnecter")}</T>
    </ScrollView>
  );
}

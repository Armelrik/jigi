import { Alert, RefreshControl, ScrollView, View } from "react-native";
import type { ActionDto, MeetingDto } from "../../../src/lib/types";
import { api } from "@/api";
import { openRoom, startMeeting } from "@/call";
import { dayLabel, time } from "@/format";
import { useSession } from "@/session";
import { Button, Notice, T, useColors } from "@/ui";
import { usePoll } from "@/use-poll";

export default function Home() {
  const { me, logout } = useSession(), c = useColors(), m = usePoll<MeetingDto[]>("/meetings", 30_000), a = usePoll<ActionDto[]>("/actions", 60_000);
  const move = async (x: ActionDto, status: ActionDto["status"]) => { try { await api(`/actions/${x.id}`, "PATCH", { status }); await a.load(); } catch (e) { Alert.alert("Action non modifiée", (e as Error).message); } };
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 14 }} refreshControl={<RefreshControl refreshing={m.busy} onRefresh={() => { void m.refresh(); void a.load(); }} />}>
      <View><T size={26} bold>Bonjour {me?.user.name.split(" ")[0]},</T><T soft>{me?.org.name}</T></View>
      <Button title="Nouvelle réunion" onPress={() => void startMeeting({ kind: "INSTANT" })} />
      <T size={18} bold style={{ marginTop: 10 }}>Réunions à venir</T>
      {!!m.error && <Notice>{m.error}</Notice>}
      {m.data?.map((x) => (
        <View key={x.id} style={{ backgroundColor: c.surface, borderColor: c.line, borderWidth: 1, borderRadius: 14, padding: 14, gap: 10 }}>
          <View><T bold>{x.title}</T><T soft size={13}>{dayLabel(x.startAt)} · {time(x.startAt)} · {x.durationMin} min{x.state === "LIVE" ? " · En cours" : ""}</T></View>
          <Button tone={x.state === "LIVE" ? "primary" : "soft"} title={x.isHost && x.state !== "LIVE" ? "Démarrer" : "Rejoindre"} onPress={() => void openRoom(x.code)} />
        </View>
      ))}
      {m.data?.length === 0 && <T soft>Rien de prévu.</T>}
      {!!a.data?.length && <T size={18} bold style={{ marginTop: 10 }}>Mes actions</T>}
      {a.data?.map((x) => (
        <View key={x.id} style={{ backgroundColor: c.surface, borderColor: c.line, borderWidth: 1, borderRadius: 14, padding: 14, gap: 10 }}>
          <View><T bold>{x.title}</T><T soft size={13}>#{x.channel}{x.dueOn ? ` · pour le ${new Date(`${x.dueOn}T12:00:00`).toLocaleDateString("fr-FR", { day: "numeric", month: "short" })}` : ""}{x.status === "DOING" ? " · En cours" : ""}</T></View>
          <Button tone="soft" title={x.status === "TODO" ? "Commencer" : "Terminer"} onPress={() => void move(x, x.status === "TODO" ? "DOING" : "DONE")} />
        </View>
      ))}
      <T style={{ color: c.link, marginTop: 24, textAlign: "center" }} accessibilityRole="button" onPress={() => Alert.alert("Se déconnecter ?", "Les messages pas encore envoyés seront effacés de ce téléphone.", [{ text: "Annuler", style: "cancel" }, { text: "Se déconnecter", style: "destructive", onPress: () => void logout() }])}>Se déconnecter</T>
    </ScrollView>
  );
}

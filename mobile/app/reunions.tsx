import { FlatList, Pressable, RefreshControl, View } from "react-native";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import type { MeetingDto } from "../../src/lib/types";
import { dayLabel, time } from "@/format";
import { ChatButton } from "@/meeting";
import { Notice, T, useColors } from "@/ui";
import { usePoll } from "@/use-poll";
import { t } from "@/i18n";

export default function PastMeetings() {
  const c = useColors(), router = useRouter(), q = usePoll<MeetingDto[]>("/meetings?scope=past", 60_000);
  return (
    <FlatList data={q.data ?? []} keyExtractor={(m) => m.id} contentContainerStyle={{ padding: 16, gap: 10 }} refreshControl={<RefreshControl refreshing={q.busy} onRefresh={() => void q.refresh()} />}
      ListHeaderComponent={q.error ? <Notice>{q.error}</Notice> : undefined} ListEmptyComponent={q.data ? <T soft style={{ padding: 24, textAlign: "center" }}>{t("Aucune réunion passée")}</T> : undefined}
      renderItem={({ item: m }) => {
        const on = m.recordings > 0, card = { backgroundColor: c.surface, borderColor: c.line, borderWidth: 1, borderRadius: 14, padding: 14, flexDirection: "row", alignItems: "center", gap: 12 } as const;
        const text = <View style={{ flex: 1, gap: 2 }}><T bold>{m.title}</T><T soft size={13}>{dayLabel(m.startAt)} · {time(m.startAt)}{m.state === "CANCELED" ? ` · ${t("Annulée")}` : ""}</T>{on && <T size={13} style={{ color: c.link }}>{t("Enregistrement et compte rendu")}</T>}<ChatButton m={m} /></View>;
        return on ? <Pressable accessibilityRole="button" onPress={() => router.push({ pathname: "/reunion/[id]", params: { id: m.id } })} style={({ pressed }) => [card, { opacity: pressed ? 0.7 : 1 }]}>{text}<Ionicons name="chevron-forward" size={20} color={c.soft} /></Pressable> : <View style={card}>{text}</View>;
      }} />
  );
}

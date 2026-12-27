import { FlatList, Pressable, RefreshControl, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { peerId, type ConversationDto } from "../../../src/lib/types";
import { useSession } from "@/session";
import { Avatar, BRAND, GroupIcon, Notice, T, useColors } from "@/ui";
import { usePoll } from "@/use-poll";
import { t } from "@/i18n";

export default function Messages() {
  const c = useColors(), router = useRouter(), { me } = useSession(), q = usePoll<ConversationDto[]>("/conversations", 5_000), list = (q.data ?? []).filter((x) => x.joined);
  return (
    <FlatList data={list} keyExtractor={(x) => x.id} refreshControl={<RefreshControl refreshing={q.busy} onRefresh={q.refresh} />}
      ListHeaderComponent={q.error ? <Notice>{q.error}</Notice> : undefined} ListEmptyComponent={q.data ? <T soft style={{ padding: 24, textAlign: "center" }}>{t("Aucune conversation. Écrivez à un collègue depuis Contacts.")}</T> : undefined}
      renderItem={({ item: x }) => (
        <Pressable accessibilityRole="button" onPress={() => router.push({ pathname: "/conversation/[id]", params: { id: x.id, name: x.name, channel: x.kind === "CHANNEL" ? "1" : "" } })} style={{ flexDirection: "row", alignItems: "center", gap: 12, padding: 14, backgroundColor: c.surface, borderBottomWidth: 1, borderBottomColor: c.line }}>
          {x.kind === "DM" ? <Avatar name={x.name} id={peerId(x, me?.membershipId ?? "")} /> : x.kind === "GROUP" ? <GroupIcon /> : <View style={{ width: 44, height: 44, borderRadius: 12, backgroundColor: c.tint, alignItems: "center", justifyContent: "center" }}><Text style={{ color: c.link, fontSize: 20, fontWeight: "700" }}>#</Text></View>}
          <T bold={x.unread > 0} style={{ flex: 1 }} numberOfLines={1} size={16}>{x.name}</T>
          {x.unread > 0 && <View style={{ backgroundColor: BRAND, borderRadius: 12, minWidth: 24, height: 24, paddingHorizontal: 7, alignItems: "center", justifyContent: "center" }}><Text style={{ color: "#fff", fontWeight: "700", fontSize: 12 }}>{x.unread > 99 ? "99+" : x.unread}</Text></View>}
        </Pressable>
      )} />
  );
}

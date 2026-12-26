import { Alert, FlatList, Pressable, View } from "react-native";
import { useRouter } from "expo-router";
import type { Person } from "../../../src/lib/types";
import { api } from "@/api";
import { useSession } from "@/session";
import { Avatar, Notice, T, useColors } from "@/ui";
import { usePoll } from "@/use-poll";
import { t } from "@/i18n";

export default function Contacts() {
  const c = useColors(), router = useRouter(), { me } = useSession(), q = usePoll<Person[]>("/members", 30_000);
  const open = async (p: Person) => { try { const { id } = await api<{ id: string }>("/conversations", "POST", { kind: "DM", memberId: p.id }); router.push({ pathname: "/conversation/[id]", params: { id, name: p.name, channel: "" } }); } catch (e) { Alert.alert(t("Discussion impossible"), (e as Error).message); } };
  return <FlatList data={(q.data ?? []).filter((p) => p.id !== me?.membershipId)} keyExtractor={(p) => p.id} ListHeaderComponent={q.error ? <Notice>{q.error}</Notice> : undefined} ListEmptyComponent={q.data ? <T soft style={{ padding: 24, textAlign: "center" }}>{t("Invitez vos collègues depuis Jigi sur le web.")}</T> : undefined}
    renderItem={({ item: p }) => <Pressable accessibilityRole="button" accessibilityLabel={t`Écrire à ${p.name}`} onPress={() => void open(p)} style={{ flexDirection: "row", gap: 12, alignItems: "center", padding: 14, backgroundColor: c.surface, borderBottomWidth: 1, borderBottomColor: c.line }}><Avatar name={p.name} online={p.presence !== "offline"} /><View style={{ flex: 1 }}><T bold>{p.name}</T><T soft size={13} numberOfLines={1}>{p.title ?? p.email}</T></View></Pressable>} />;
}

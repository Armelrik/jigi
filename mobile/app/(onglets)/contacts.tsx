import { formatPhone } from "../../../src/domain/phone";
import { useState } from "react";
import { Alert, FlatList, Pressable, View } from "react-native";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import type { ConversationDto, Person } from "../../../src/lib/types";
import { api } from "@/api";
import { useSession } from "@/session";
import { Avatar, BRAND, Button, Notice, T, useColors } from "@/ui";
import { usePoll } from "@/use-poll";
import { t } from "@/i18n";

export default function Contacts() {
  const c = useColors(), router = useRouter(), { me } = useSession(), q = usePoll<Person[]>("/members", 30_000), others = (q.data ?? []).filter((p) => p.id !== me?.membershipId);
  const [picked, setPicked] = useState<string[] | null>(null), [busy, setBusy] = useState(false); // null : pas de groupe en préparation
  const go = async (body: object, name?: string) => {
    if (busy) return; setBusy(true);
    try {
      const { id } = await api<{ id: string }>("/conversations", "POST", body);
      const title = name ?? (await api<ConversationDto[]>("/conversations").catch(() => [])).find((x) => x.id === id)?.name ?? t("Groupe");
      setPicked(null); router.push({ pathname: "/conversation/[id]", params: { id, name: title, channel: "" } });
    } catch (e) { Alert.alert(t("Discussion impossible"), (e as Error).message); } finally { setBusy(false); }
  };
  const toggle = (id: string) => setPicked((v) => (v!.includes(id) ? v!.filter((x) => x !== id) : [...v!, id]));
  return (
    <View style={{ flex: 1 }}>
      <FlatList data={others} extraData={picked} keyExtractor={(p) => p.id} ListHeaderComponent={<>{q.error ? <Notice>{q.error}</Notice> : null}{others.length > 1 && !picked && <View style={{ padding: 14 }}><Button tone="soft" title={t("Nouveau groupe")} onPress={() => setPicked([])} /></View>}</>} ListEmptyComponent={q.data ? <T soft style={{ padding: 24, textAlign: "center" }}>{t("Invitez vos collègues depuis Jigi sur le web.")}</T> : undefined}
        renderItem={({ item: p }) => { const on = !!picked?.includes(p.id); return <Pressable accessibilityRole={picked ? "checkbox" : "button"} accessibilityState={picked ? { checked: on } : undefined} accessibilityLabel={picked ? p.name : t`Écrire à ${p.name}`} onPress={() => (picked ? toggle(p.id) : void go({ kind: "DM", memberId: p.id }, p.name))} style={{ flexDirection: "row", gap: 12, alignItems: "center", padding: 14, backgroundColor: c.surface, borderBottomWidth: 1, borderBottomColor: c.line }}><Avatar name={p.name} id={p.id} online={p.presence !== "offline"} /><View style={{ flex: 1 }}><T bold>{p.name}</T><T soft size={13} numberOfLines={1}>{p.title ?? p.email ?? (p.phone && formatPhone(p.phone))}</T></View>{picked && <Ionicons name={on ? "checkmark-circle" : "ellipse-outline"} size={26} color={on ? BRAND : c.soft} />}</Pressable>; }} />
      {picked && <View style={{ flexDirection: "row", gap: 12, padding: 14, backgroundColor: c.surface, borderTopWidth: 1, borderTopColor: c.line }}><View style={{ flex: 1 }}><Button tone="soft" title={t("Annuler")} onPress={() => setPicked(null)} /></View><View style={{ flex: 1 }}><Button title={t("Créer le groupe")} disabled={busy || picked.length < 2} onPress={() => void go({ kind: "GROUP", memberIds: picked })} /></View></View>}
    </View>
  );
}

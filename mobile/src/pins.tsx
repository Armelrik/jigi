import { Ionicons } from "@expo/vector-icons";
import { useEffect, useState } from "react";
import { Pressable, View } from "react-native";
import type { MessageDto } from "../../src/lib/types";
import { api } from "@/api";
import { dayLabel, plain, time } from "@/format";
import { Sheet } from "@/sheet";
import { T, useColors } from "@/ui";
import { usePoll } from "@/use-poll";
import { t } from "@/i18n";

const text = (m: MessageDto) => plain(m.body) || m.files[0]?.name || "";
/** Bandeau des messages épinglés. `mark` change dès qu'une épingle bouge dans le fil. */
export function Pins({ id, mark, joined, act }: { id: string; mark: string; joined: boolean; act: (fn: () => Promise<unknown>) => Promise<void> }) {
  const c = useColors(), { data = [], load } = usePoll<MessageDto[]>(`/conversations/${id}/pins`, 60_000), [open, setOpen] = useState(false), title = t`Messages épinglés (${data.length})`;
  useEffect(() => { void load(); }, [mark, load]);
  if (!data.length) return null;
  return (<>
    <Pressable accessibilityRole="button" accessibilityLabel={title} onPress={() => setOpen(true)} style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 10, minHeight: 44, paddingHorizontal: 14, backgroundColor: pressed ? c.tint : c.muted, borderBottomWidth: 1, borderBottomColor: c.line })}><Ionicons name="pin" size={17} color={c.link} /><T size={14} numberOfLines={1} style={{ flex: 1 }}><T size={14} bold>{data[0]!.senderName}</T> {text(data[0]!)}</T>{data.length > 1 && <T soft size={13}>+{data.length - 1}</T>}</Pressable>
    <Sheet title={title} open={open} onClose={() => setOpen(false)}>{data.map((m) => <View key={m.id} style={{ flexDirection: "row", gap: 10, paddingHorizontal: 20, paddingVertical: 12, borderTopWidth: 1, borderTopColor: c.line }}><View style={{ flex: 1, gap: 4 }}><T soft size={12}><T size={12} bold>{m.senderName}</T> · {dayLabel(m.createdAt)} · {time(m.createdAt)}</T><T selectable>{text(m)}</T></View>{joined && <Pressable accessibilityRole="button" accessibilityLabel={t("Détacher")} hitSlop={8} onPress={() => { if (data.length === 1) setOpen(false); void act(() => api(`/messages/${m.id}/pin`, "POST", { pinned: false })).then(load); }} style={{ width: 40, height: 40, alignItems: "center", justifyContent: "center" }}><Ionicons name="close" size={22} color={c.soft} /></Pressable>}</View>)}</Sheet>
  </>);
}

import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Pressable, View } from "react-native";
import type { ScheduledDto } from "../../src/lib/types";
import { api } from "@/api";
import { dayLabel, plain, time } from "@/format";
import { Sheet } from "@/sheet";
import { Notice, RED, T, useColors } from "@/ui";
import { usePoll } from "@/use-poll";
import { t } from "@/i18n";

/** Conversation dont le brouillon vient d'être programmé : son champ se vide au retour de l'écran « Programmer l'envoi ». */
let planned: string | null = null;
export const markPlanned = (id: string) => { planned = id; };
export const usePlanned = (id: string, clear: () => void) => useFocusEffect(useCallback(() => { if (planned === id) { planned = null; clear(); } }, [id])); // eslint-disable-line

export function ScheduledBar({ id, act, onEdit }: { id: string; act: (fn: () => Promise<unknown>) => Promise<void>; onEdit: (body: string) => void }) {
  const c = useColors(), { data = [], error, load } = usePoll<ScheduledDto[]>(`/conversations/${id}/scheduled`, 20_000), [open, setOpen] = useState(false);
  const run = (fn: () => Promise<unknown>) => { if (data.length === 1) setOpen(false); void act(fn).then(load); };
  if (!data.length) return null;
  const small = (label: string, onPress: () => void, color = c.link) => <Pressable accessibilityRole="button" onPress={onPress} style={{ minHeight: 40, justifyContent: "center", paddingRight: 18 }}><T size={14} bold style={{ color }}>{label}</T></Pressable>;
  return (<>
    <Pressable accessibilityRole="button" onPress={() => setOpen(true)} style={{ flexDirection: "row", alignItems: "center", gap: 8, minHeight: 40, paddingHorizontal: 14, backgroundColor: c.surface, borderTopWidth: 1, borderTopColor: c.line }}><Ionicons name="time-outline" size={17} color={c.link} /><T size={14} bold style={{ color: c.link }}>{t`${data.length} message${data.length > 1 ? "s" : ""} programmé${data.length > 1 ? "s" : ""}`}</T></Pressable>
    <Sheet title={t("Messages programmés")} open={open} onClose={() => setOpen(false)}>{!!error && <Notice>{error}</Notice>}{data.map((m) => <View key={m.id} style={{ paddingHorizontal: 20, paddingVertical: 12, gap: 4, borderTopWidth: 1, borderTopColor: c.line }}><T soft size={13} bold>{dayLabel(m.sendAt)} · {time(m.sendAt)}</T>{m.failed && <T size={13} style={{ color: RED }}>{t("Non envoyé : vous n'aviez plus accès à la conversation.")}</T>}<T>{plain(m.body)}</T>
      <View style={{ flexDirection: "row", flexWrap: "wrap" }}>{small(t("Envoyer maintenant"), () => run(() => api(`/scheduled/${m.id}`, "POST", {})))}{small(t("Modifier"), () => { setOpen(false); run(async () => { await api(`/scheduled/${m.id}`, "DELETE"); onEdit(plain(m.body)); }); })}{small(t("Annuler l'envoi"), () => run(() => api(`/scheduled/${m.id}`, "DELETE")), RED)}</View></View>)}</Sheet>
  </>);
}

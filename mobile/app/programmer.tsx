import { useLocalSearchParams, useRouter } from "expo-router";
import { useHeaderHeight } from "expo-router/react-navigation";
import { useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, TextInput, View } from "react-native";
import { api } from "@/api";
import { dayLabel } from "@/format";
import { Month, useMonth } from "@/month";
import { Pick, hours, two } from "@/pick";
import { markPlanned } from "@/scheduled";
import { Button, Notice, T, useColors } from "@/ui";
import { t } from "@/i18n";

const at = (days: number, hour: number) => { const d = new Date(); d.setDate(d.getDate() + days); d.setHours(hour, 0, 0, 0); return d; };
const clock = (d: Date) => `${two(d.getHours())}:${two(d.getMinutes())}`;

/** Programmer l'envoi d'un message. L'heure est celle du téléphone. */
export default function Schedule() {
  const { id, texte } = useLocalSearchParams<{ id: string; texte?: string }>(), c = useColors(), router = useRouter(), header = useHeaderHeight();
  const m = useMonth(() => at(1, 8)), [hour, setHour] = useState("08:00"), [body, setBody] = useState(texte ?? ""), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const quick = [[t("Dans une heure"), new Date(Date.now() + 3_600_000)], [t("Demain à 8 h"), at(1, 8)], [t("Lundi à 8 h"), at(((8 - new Date().getDay()) % 7) || 7, 8)]] as const;
  const save = async () => {
    const [h = 0, mn = 0] = hour.split(":").map(Number), when = new Date(m.day.getFullYear(), m.day.getMonth(), m.day.getDate(), h, mn);
    if (when.getTime() <= Date.now()) return setError(t("Choisissez une heure à venir."));
    setBusy(true); setError("");
    try { await api(`/conversations/${id}/scheduled`, "POST", { body: body.trim(), sendAt: when.toISOString() }); markPlanned(id); router.back(); } catch (e) { setError((e as Error).message); setBusy(false); }
  };
  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"} keyboardVerticalOffset={header}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 18, paddingBottom: 40 }}>
        <View style={{ gap: 6 }}><T size={14} bold>{t("Message")}</T><TextInput accessibilityLabel={t("Message")} value={body} onChangeText={setBody} multiline maxLength={4000} style={{ minHeight: 80, maxHeight: 160, textAlignVertical: "top", borderWidth: 1, borderColor: c.line, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16, color: c.ink, backgroundColor: c.surface }} /></View>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>{quick.map(([label, d]) => <Pressable key={label} accessibilityRole="button" onPress={() => { m.onDay(d); setHour(clock(d)); }} style={({ pressed }) => ({ minHeight: 44, justifyContent: "center", paddingHorizontal: 14, borderRadius: 22, backgroundColor: c.tint, opacity: pressed ? 0.7 : 1 })}><T size={14} bold style={{ color: c.link }}>{label}</T></Pressable>)}</View>
        <View style={{ gap: 6 }}><T size={14} bold>{t("Date")}</T><T soft size={14}>{dayLabel(m.day.toISOString()).replace(/^./, (x) => x.toUpperCase())}</T><Month {...m} min={new Date()} /></View>
        <View style={{ flexDirection: "row" }}><Pick label={t("Heure")} value={hour} onChange={setHour} options={hours(hour)} /></View>
        <T soft size={13}>{t("Le message part à l'heure choisie, même si vous n'êtes pas connecté.")}</T>
        {!!error && <Notice>{error}</Notice>}<Button title={t("Programmer")} disabled={busy || !body.trim()} onPress={() => void save()} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

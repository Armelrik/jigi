import { Ionicons } from "@expo/vector-icons";
import { randomUUID } from "expo-crypto";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useHeaderHeight } from "expo-router/react-navigation";
import { useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Switch, TextInput, View } from "react-native";
import { api } from "@/api";
import { BRAND, Button, Notice, T, useColors } from "@/ui";
import { t } from "@/i18n";

export default function NewPoll() {
  const { id } = useLocalSearchParams<{ id: string }>(), c = useColors(), router = useRouter(), header = useHeaderHeight(), [clientId] = useState(randomUUID);
  const [question, setQuestion] = useState(""), [options, setOptions] = useState(["", ""]), [multiple, setMultiple] = useState(false), [anonymous, setAnonymous] = useState(false), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const filled = options.map((o) => o.trim()).filter(Boolean);
  const save = async () => { setBusy(true); setError(""); try { await api(`/conversations/${id}/polls`, "POST", { clientId, question: question.trim(), options: filled, multiple, anonymous }); router.back(); } catch (e) { setError((e as Error).message); setBusy(false); } };
  const input = { flex: 1, minHeight: 50, borderWidth: 1, borderColor: c.line, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16, color: c.ink, backgroundColor: c.surface } as const;
  const toggle = (label: string, value: boolean, set: (v: boolean) => void) => <View style={{ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 44 }}><T style={{ flex: 1 }}>{label}</T><Switch accessibilityLabel={label} value={value} onValueChange={set} trackColor={{ true: BRAND }} /></View>;
  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"} keyboardVerticalOffset={header}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 18, paddingBottom: 40 }}>
        <View style={{ gap: 6 }}><T size={14} bold>{t("Question")}</T><View style={{ flexDirection: "row" }}><TextInput accessibilityLabel={t("Question")} value={question} onChangeText={setQuestion} maxLength={300} multiline style={input} /></View></View>
        <View style={{ gap: 8 }}><T size={14} bold>{t("Réponses")}</T>
          {options.map((o, i) => <View key={i} style={{ flexDirection: "row", alignItems: "center", gap: 6 }}><TextInput accessibilityLabel={t`Réponse ${i + 1}`} placeholder={t`Réponse ${i + 1}`} placeholderTextColor={c.soft} value={o} maxLength={120} onChangeText={(v) => setOptions(options.map((x, k) => (k === i ? v : x)))} style={input} />{options.length > 2 && <Pressable accessibilityRole="button" accessibilityLabel={t`Retirer la réponse ${i + 1}`} onPress={() => setOptions(options.filter((_, k) => k !== i))} style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}><Ionicons name="close" size={22} color={c.soft} /></Pressable>}</View>)}
          {options.length < 10 && <Button tone="soft" title={t("Ajouter une réponse")} onPress={() => setOptions([...options, ""])} />}</View>
        <View>{toggle(t("Plusieurs réponses possibles"), multiple, setMultiple)}{toggle(t("Vote anonyme : personne ne voit qui a répondu quoi"), anonymous, setAnonymous)}</View>
        {!!error && <Notice>{error}</Notice>}<Button title={t("Publier le sondage")} disabled={busy || !question.trim() || filled.length < 2} onPress={() => void save()} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

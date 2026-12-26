import { useEffect, useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, RefreshControl, ScrollView, TextInput, View } from "react-native";
import { useHeaderHeight } from "expo-router/react-navigation";
import type { DailyDto, DailyRunDto } from "../../../src/lib/types";
import { api } from "@/api";
import { time } from "@/format";
import { useSession } from "@/session";
import { Avatar, BRAND, Button, Notice, T, useColors } from "@/ui";
import { usePoll } from "@/use-poll";

function Answer({ run, onDone }: { run: DailyRunDto; onDone: () => void }) {
  const c = useColors(), [answers, setAnswers] = useState(() => run.questions.map((_, i) => run.mine?.answers[i] ?? "")), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const send = async (absent: boolean) => { setBusy(true); setError(""); try { await api(`/daily/${run.id}/response`, "POST", absent ? { absent } : { answers }); onDone(); } catch (e) { setError((e as Error).message); setBusy(false); } };
  return (
    <View style={{ backgroundColor: c.surface, borderColor: c.line, borderWidth: 1, borderRadius: 14, padding: 14, gap: 12 }}>
      <View><T size={18} bold>Votre point du jour</T><T soft size={13}>{new Date() < new Date(run.dueAt) ? `À remplir avant ${time(run.dueAt)}` : `Échéance passée (${time(run.dueAt)}), réponse encore possible`}</T></View>
      {run.questions.map((q, i) => <View key={i} style={{ gap: 6 }}><T size={14} bold>{q}</T><TextInput multiline maxLength={2000} accessibilityLabel={q} value={answers[i]} onChangeText={(t) => setAnswers((a) => a.map((x, j) => (j === i ? t : x)))} style={{ minHeight: 64, textAlignVertical: "top", borderWidth: 1, borderColor: c.line, borderRadius: 12, padding: 12, fontSize: 16, color: c.ink }} /></View>)}
      {!!error && <Notice>{error}</Notice>}
      <Button title="Envoyer" disabled={busy || !answers.some((a) => a.trim())} onPress={() => void send(false)} /><Button tone="soft" title="Je suis absent aujourd'hui" disabled={busy} onPress={() => void send(true)} />
    </View>
  );
}
function Run({ id, onChange }: { id: string; onChange: () => void }) {
  const { me } = useSession(), c = useColors(), r = usePoll<DailyRunDto>(`/daily/${id}`, 15_000), [edit, setEdit] = useState(false), run = r.data;
  if (!run) return r.error ? <Notice>{r.error}</Notice> : null;
  return (<>
    {run.canAnswer && (!run.mine || edit) && <Answer key={`${run.day}:${run.questions.length}`} run={run} onDone={() => { setEdit(false); void r.load(); onChange(); }} />}
    {!run.planned && <T soft>Pas de Daily aujourd&apos;hui.</T>}
    {run.responses.map((x) => (
      <View key={x.memberId} style={{ backgroundColor: c.surface, borderColor: c.line, borderWidth: 1, borderRadius: 14, padding: 14, gap: 10 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}><Avatar name={x.name} size={36} /><View style={{ flex: 1 }}><T bold>{x.name}</T><T soft size={12}>{x.absent ? "Absent" : time(x.at)}</T></View>{x.memberId === me?.membershipId && run.canAnswer && !edit && <Pressable accessibilityRole="button" hitSlop={10} onPress={() => setEdit(true)}><T style={{ color: c.link }}>Modifier</T></Pressable>}</View>
        {!x.absent && run.questions.map((q, i) => (x.answers[i] ? <View key={i}><T soft size={12}>{q}</T><T selectable>{x.answers[i]}</T></View> : null))}
      </View>))}
    {run.planned && run.missing.length > 0 && <T soft size={13}>{new Date() < new Date(run.dueAt) ? "En attente" : "Sans réponse"} : {run.missing.join(", ")}</T>}
  </>);
}
export default function DailyTab() {
  const c = useColors(), header = useHeaderHeight(), list = usePoll<DailyDto[]>("/daily", 60_000), [picked, setPicked] = useState<string>(), first = list.data?.find((d) => d.today && !d.today.mine)?.id ?? list.data?.[0]?.id;
  // Le choix initial reste stable : répondre ne fait pas sauter à une autre équipe.
  useEffect(() => { if (!picked && first) setPicked(first); }, [picked, first]);
  const cur = list.data?.find((d) => d.id === picked);
  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"} keyboardVerticalOffset={header}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 14 }} refreshControl={<RefreshControl refreshing={list.busy} onRefresh={list.refresh} />}>
        {!!list.error && <Notice>{list.error}</Notice>}
        {(list.data?.length ?? 0) > 1 && <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>{list.data!.map((d) => <Pressable key={d.id} accessibilityRole="button" accessibilityState={{ selected: d.id === cur?.id }} onPress={() => setPicked(d.id)} style={{ borderRadius: 20, borderWidth: 1, borderColor: d.id === cur?.id ? BRAND : c.line, backgroundColor: d.id === cur?.id ? c.tint : c.surface, paddingHorizontal: 14, paddingVertical: 9 }}><T size={14} style={{ color: d.id === cur?.id ? c.link : c.soft }}># {d.channel}{d.today ? `  ${d.today.answered}/${d.today.members}` : ""}</T></Pressable>)}</View>}
        {cur && <Run key={cur.id} id={cur.id} onChange={() => void list.load()} />}
        {list.data?.length === 0 && <T soft>Aucun Daily pour l&apos;instant. Un responsable peut en créer un depuis Jigi sur le web.</T>}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

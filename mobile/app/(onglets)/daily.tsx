import { useEffect, useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, RefreshControl, ScrollView, TextInput, View } from "react-native";
import { useHeaderHeight } from "expo-router/react-navigation";
import type { DailyDto, DailyRunDto, FileDto } from "../../../src/lib/types";
import { api } from "@/api";
import { useAttachments } from "@/attach";
import { time } from "@/format";
import { useSession } from "@/session";
import { Avatar, BRAND, Button, Notice, T, useColors } from "@/ui";
import { VoicePlayer, VoiceRecorder } from "@/voice";
import { usePoll } from "@/use-poll";
import { t } from "@/i18n";

/** Réponse vocale à une question : une seule, réécoutable avant l'envoi. */
function VoiceAnswer({ conversationId, question, value, onChange, onBusy }: { conversationId: string; question: string; value: FileDto | null; onChange: (f: FileDto | null) => void; onBusy: (b: boolean) => void }) {
  const c = useColors(), att = useAttachments(conversationId), [rec, setRec] = useState(false), ready = !att.busy && att.list.some((x) => x.file), waiting = rec || att.list.length > 0, x = att.list[0];
  useEffect(() => { if (ready) onChange(att.take()[0] ?? null); });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { onBusy(waiting); return () => onBusy(false); }, [waiting]);
  const link = (label: string, a11y: string, onPress: () => void) => <Pressable accessibilityRole="button" accessibilityLabel={a11y} hitSlop={8} onPress={onPress} style={{ paddingVertical: 6 }}><T size={14} bold style={{ color: c.link }}>{label}</T></Pressable>;
  if (rec) return <View style={{ flexDirection: "row" }}><VoiceRecorder label={t("Garder cette réponse vocale")} onCancel={() => setRec(false)} onDone={(f) => { setRec(false); att.voice(f); }} /></View>;
  if (x) return <View style={{ flexDirection: "row", alignItems: "center", gap: 16 }}><T soft size={13} style={{ flex: 1 }}>{x.error ?? t`Envoi… ${Math.round(x.progress * 100)} %`}</T>{x.error && link(t("Réessayer"), t`Réessayer ${t("Répondre à la voix")}`, () => att.retry(x))}{link(t("Retirer"), t`Retirer la réponse vocale : ${question}`, () => att.remove(x))}</View>;
  if (value) return <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}><VoicePlayer file={value} />{link(t("Retirer"), t`Retirer la réponse vocale : ${question}`, () => onChange(null))}</View>;
  return link(t("Répondre à la voix"), t`Répondre à la voix : ${question}`, () => setRec(true));
}
function Answer({ run, onDone }: { run: DailyRunDto; onDone: () => void }) {
  const c = useColors(), [answers, setAnswers] = useState(() => run.questions.map((_, i) => run.mine?.answers[i] ?? "")), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const { me } = useSession(), [voices, setVoices] = useState<(FileDto | null)[]>(() => run.questions.map((_, i) => run.mine?.voices[i] ?? null)), [pending, setPending] = useState<number[]>([]);
  const send = async (absent: boolean) => { setBusy(true); setError(""); try { await api(`/daily/${run.id}/response`, "POST", absent ? { absent } : { answers, voices: voices.map((v) => v?.id ?? null) }); onDone(); } catch (e) { setError((e as Error).message); setBusy(false); } };
  return (
    <View style={{ backgroundColor: c.surface, borderColor: c.line, borderWidth: 1, borderRadius: 14, padding: 14, gap: 12 }}>
      <View><T size={18} bold>{t("Votre point du jour")}</T><T soft size={13}>{new Date() < new Date(run.dueAt) ? t`À remplir avant ${time(run.dueAt)}` : t`Échéance passée (${time(run.dueAt)}), réponse encore possible`}</T></View>
      {run.questions.map((q, i) => <View key={i} style={{ gap: 6 }}><T size={14} bold>{q}</T><TextInput multiline maxLength={2000} accessibilityLabel={q} value={answers[i]} onChangeText={(v) => setAnswers((a) => a.map((x, j) => (j === i ? v : x)))} style={{ minHeight: 64, textAlignVertical: "top", borderWidth: 1, borderColor: c.line, borderRadius: 12, padding: 12, fontSize: 16, color: c.ink }} />{me?.filesEnabled && <VoiceAnswer conversationId={run.conversationId} question={q} value={voices[i] ?? null} onChange={(f) => setVoices((l) => l.map((v, j) => (j === i ? f : v)))} onBusy={(b) => setPending((l) => (b ? [...l, i] : l.filter((n) => n !== i)))} />}</View>)}
      {!!error && <Notice>{error}</Notice>}
      <Button title={t("Envoyer")} disabled={busy || pending.length > 0 || (!answers.some((a) => a.trim()) && !voices.some(Boolean))} onPress={() => void send(false)} /><Button tone="soft" title={t("Je suis absent aujourd'hui")} disabled={busy} onPress={() => void send(true)} />
    </View>
  );
}
function Run({ id, onChange }: { id: string; onChange: () => void }) {
  const { me } = useSession(), c = useColors(), r = usePoll<DailyRunDto>(`/daily/${id}`, 15_000), [edit, setEdit] = useState(false), run = r.data;
  if (!run) return r.error ? <Notice>{r.error}</Notice> : null;
  return (<>
    {run.canAnswer && (!run.mine || edit) && <Answer key={`${run.day}:${run.questions.length}`} run={run} onDone={() => { setEdit(false); void r.load(); onChange(); }} />}
    {!run.planned && <T soft>{t("Pas de Daily aujourd’hui.")}</T>}
    {run.responses.map((x) => (
      <View key={x.memberId} style={{ backgroundColor: c.surface, borderColor: c.line, borderWidth: 1, borderRadius: 14, padding: 14, gap: 10 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}><Avatar name={x.name} id={x.memberId} size={36} /><View style={{ flex: 1 }}><T bold>{x.name}</T><T soft size={12}>{x.absent ? t("Absent") : time(x.at)}</T></View>{x.memberId === me?.membershipId && run.canAnswer && !edit && <Pressable accessibilityRole="button" hitSlop={10} onPress={() => setEdit(true)}><T style={{ color: c.link }}>{t("Modifier")}</T></Pressable>}</View>
        {!x.absent && run.questions.map((q, i) => (x.answers[i] || x.voices[i] ? <View key={i}><T soft size={12}>{q}</T>{!!x.answers[i] && <T selectable>{x.answers[i]}</T>}{x.voices[i] && <VoicePlayer file={x.voices[i]} />}</View> : null))}
      </View>))}
    {run.planned && run.missing.length > 0 && <T soft size={13}>{new Date() < new Date(run.dueAt) ? t("En attente :") : t("Sans réponse :")}{" "}{run.missing.join(", ")}</T>}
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
        {list.data?.length === 0 && <T soft>{t("Aucun Daily pour l’instant. Un responsable peut en créer un depuis Jigi sur le web.")}</T>}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

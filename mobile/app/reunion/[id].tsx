import { useEffect, useState } from "react";
import { ActivityIndicator, Alert, KeyboardAvoidingView, Linking, Platform, RefreshControl, ScrollView, Share, View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import type { RecordingDto, ReportDto } from "../../../src/lib/types";
import { ActionCard } from "@/action";
import { api } from "@/api";
import { dayLabel, time } from "@/format";
import { PlayerBar, useRecording } from "@/player";
import { At, PARTS } from "@/points";
import { Review } from "@/review";
import { BRAND, Button, Notice, RED, T, useColors } from "@/ui";
import { usePoll } from "@/use-poll";
import { t } from "@/i18n";

const moving = (r: RecordingDto) => ["STARTING", "RECORDING", "PROCESSING"].includes(r.state) || r.text === "RUNNING" || r.minutesState === "RUNNING";

export default function MeetingReport() {
  const { id } = useLocalSearchParams<{ id: string }>(), [ms, setMs] = useState(5000), q = usePoll<ReportDto>(`/meetings/${id}/recordings`, ms), d = q.data, busy = !d || d.recordings.some(moving);
  useEffect(() => setMs(busy ? 5000 : 60_000), [busy]);
  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined} keyboardVerticalOffset={90}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 40 }} refreshControl={<RefreshControl refreshing={q.busy} onRefresh={() => void q.refresh()} />}>
        {!!q.error && <Notice>{q.error}</Notice>}{!d && !q.error && <ActivityIndicator color={BRAND} />}
        {d && <View><T size={22} bold>{d.title}</T><T soft>{dayLabel(d.startAt)} · {time(d.startAt)}</T></View>}
        {d?.recordings.map((r) => <Taped key={`${r.id}:${r.minutesState}`} r={r} d={d} reload={q.load} />)}
        {d?.recordings.length === 0 && <T soft>{t("Cette réunion n'a pas été enregistrée, ou l'enregistrement a été effacé.")}</T>}
        {!!d?.actions.length && <T size={18} bold style={{ marginTop: 6 }}>{t("Actions confiées")}</T>}{d?.actions.map((a) => <ActionCard key={a.id} a={a} who onChange={() => void q.load()} />)}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function Taped({ r, d, reload }: { r: RecordingDto; d: ReportDto; reload: () => Promise<void> }) {
  const c = useColors(), p = useRecording(r.id, r.durationMs), [busy, setBusy] = useState(false), [error, setError] = useState(""), [open, setOpen] = useState(r.minutesState === "NONE"), go = r.state === "READY" && r.audio ? p.go : undefined;
  const act = async (fn: () => Promise<unknown>) => { setError(""); setBusy(true); try { await fn(); } catch (e) { setError((e as Error).message); } await reload(); setBusy(false); };
  const again = (title: string) => r.canManage && r.aiReady && r.audio && <Button tone="soft" title={title} disabled={busy} onPress={() => void act(() => api(`/recordings/${r.id}`, "POST"))} />;
  const wait = (text: string) => <View accessibilityLiveRegion="polite" style={{ flexDirection: "row", alignItems: "center", gap: 10 }}><ActivityIndicator color={BRAND} /><T soft size={14} style={{ flex: 1 }}>{text}</T></View>;
  const film = async () => { try { const { url } = await api<{ url: string }>(`/recordings/${r.id}/media?video&lien`); if (p.playing) p.toggle(); await Linking.openURL(url); } catch (e) { Alert.alert(t("Vidéo impossible à ouvrir"), (e as Error).message); } };
  const share = () => { const m = r.minutes!; void Share.share({ message: [d.title, `${dayLabel(d.startAt)} · ${time(d.startAt)}`, ...PARTS.flatMap(([k, l]) => (m[k].length ? [`\n${t(l)}`, ...m[k].map((x) => `- ${x.text}`)] : []))].join("\n") }).catch(() => {}); };
  const wipe = () => Alert.alert(t("Effacer l'enregistrement ?"), t("Effacer définitivement cet enregistrement, sa transcription et son compte rendu, pour tout le monde ?"), [{ text: t("Annuler"), style: "cancel" }, { text: t("Effacer"), style: "destructive", onPress: () => void act(() => api(`/recordings/${r.id}`, "DELETE")) }]);
  return (
    <View style={{ backgroundColor: c.surface, borderColor: c.line, borderWidth: 1, borderRadius: 14, padding: 14, gap: 14 }}>
      {d.recordings.length > 1 && <T bold>{t`Enregistrement de ${time(r.at)}`}</T>}
      {(r.state === "STARTING" || r.state === "RECORDING") && wait(t("Enregistrement en cours…"))}{r.state === "PROCESSING" && wait(t("L'enregistrement arrive, cela peut prendre quelques minutes."))}
      {r.state === "FAILED" && <T>{t("L'enregistrement a échoué : aucun fichier n'a été reçu.")}</T>}{r.state === "EXPIRED" && <T soft>{t("Le son et la transcription ont été effacés à la fin de leur durée de conservation.")}</T>}
      {r.state === "READY" && <>{r.audio && <PlayerBar p={p} />}{r.video && <Button tone="soft" title={t("Voir la vidéo")} onPress={() => void film()} />}{r.videoFailed && <T size={14}>{t("L'image n'a pas pu être enregistrée. Le son est complet.")}</T>}<T soft size={13}>{t`Effacé après ${d.keptDays} jours`}</T></>}
      {r.state === "READY" && r.text === "NONE" && again(t("Transcrire et résumer"))}
      {r.text === "RUNNING" && wait(r.progress ? t`Transcription en cours : ${r.progress} %` : t("Transcription en cours…"))}
      {r.text === "FAILED" && <><T>{r.audio ? t("La transcription n'a pas abouti.") : t("Transcription impossible : le son n'a pas été reçu séparément.")}</T>{again(t("Réessayer"))}</>}
      {r.minutesState === "RUNNING" && wait(t("Compte rendu en préparation…"))}
      {r.minutesState === "FAILED" && <><T>{t("Le compte rendu n'a pas pu être préparé. La transcription reste disponible.")}</T>{again(t("Réessayer"))}</>}
      {r.minutesState === "REJECTED" && again(t("Préparer un nouveau compte rendu"))}
      {r.minutesState === "DRAFT" && (r.minutes ? <Review minutes={r.minutes} busy={busy} go={go} send={(body) => void act(() => api(`/recordings/${r.id}/minutes`, "POST", body))} /> : <T soft>{t("Le compte rendu attend la relecture de l'organisateur.")}</T>)}
      {r.minutesState === "APPROVED" && r.minutes && <><T size={18} bold>{t("Compte rendu")}</T>{PARTS.map(([k, l]) => r.minutes![k].length > 0 && <View key={k} style={{ gap: 8 }}><T bold>{t(l)}</T>{r.minutes![k].map((x, i) => <View key={i} style={{ flexDirection: "row", gap: 10 }}><At ms={x.at} go={go} /><T style={{ flex: 1 }}>{x.text}</T></View>)}</View>)}<Button tone="soft" title={t("Partager le compte rendu")} onPress={share} /></>}
      {r.text === "DONE" && <>{r.minutesState !== "NONE" && <Button tone="soft" title={open ? t("Masquer la transcription") : t("Afficher la transcription")} onPress={() => setOpen(!open)} />}{open && (r.segments.length ? <View style={{ gap: 12 }}><T soft size={13}>{t("Automatique : elle peut contenir des erreurs, et les voix ne sont pas identifiées.")}</T>{r.segments.map((x, i) => <View key={i} style={{ gap: 4 }}><At ms={x.s} go={go} /><T selectable>{x.t}</T></View>)}</View> : <T soft>{t("Aucune parole n'a été reconnue.")}</T>)}</>}
      {!!error && <Notice>{error}</Notice>}
      {r.canManage && ["READY", "FAILED", "EXPIRED"].includes(r.state) && <T accessibilityRole="button" onPress={busy ? undefined : wipe} style={{ color: RED, paddingVertical: 10, textAlign: "center" }}>{t("Effacer l'enregistrement")}</T>}
    </View>
  );
}

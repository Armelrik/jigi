import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, FlatList, KeyboardAvoidingView, Linking, Platform, Pressable, Share, TextInput, View } from "react-native";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { randomUUID } from "expo-crypto";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useHeaderHeight } from "expo-router/react-navigation";
import { Ionicons } from "@expo/vector-icons";
import type { ConversationDto, FileDto, MessageDto, MessagePage, Person } from "../../../src/lib/types";
import { RequestError, api } from "@/api";
import { AnnounceStatus, confirmAnnouncement } from "@/announce";
import { useAttachments } from "@/attach";
import { openRoom, startMeeting } from "@/call";
import { dayLabel, plain, time } from "@/format";
import { dropThread, epoch, keepThread, recallThread } from "@/offline";
import { ReportInfo } from "@/report";
import { outbox, saveOutbox, type Draft } from "@/outbox";
import { useViewing } from "@/notify";
import { Pins } from "@/pins";
import { PollCard } from "@/poll";
import { ScheduledBar, usePlanned } from "@/scheduled";
import { useSession } from "@/session";
import { Sheet, SheetRow } from "@/sheet";
import { Avatar, BRAND, Button, Notice, T, useColors } from "@/ui";
import { usePoll } from "@/use-poll";
import { VoicePlayer, VoiceRecorder } from "@/voice";
import { offlineText, size, t } from "@/i18n";

type Row = { key: string; at: string; name: string; own: boolean; body: string; files: FileDto[]; m?: MessageDto; draft?: Draft };
const EMOJI = ["👍", "❤️", "😂", "🎉", "👀", "✅"];

export default function Conversation() {
  const { id, name, channel } = useLocalSearchParams<{ id: string; name: string; channel?: string }>(), { me } = useSession(), c = useColors(), inset = useSafeAreaInsets(), router = useRouter(), header = useHeaderHeight(), att = useAttachments(id);
  const [saved] = useState(() => recallThread(id)), [items, setItems] = useState<Map<string, MessageDto>>(() => new Map(saved?.messages.map((x) => [x.id, x]))), [drafts, setDrafts] = useState<Draft[]>(() => outbox().filter((d) => d.conversationId === id)), [text, setText] = useState(""), [error, setError] = useState(""), [more, setMore] = useState(false), [fresh, setFresh] = useState(false), [voice, setVoice] = useState<"" | "recording" | "sending">("");
  const { data: convs } = usePoll<ConversationDto[]>("/conversations", 60_000), { data: people = [] } = usePoll<Person[]>("/members", 120_000), conv = convs?.find((x) => x.id === id), joined = conv?.joined ?? true;
  const [plus, setPlus] = useState(false), [announce, setAnnounce] = useState(false), [menu, setMenu] = useState<MessageDto | null>(null);
  useViewing(id);
  usePlanned(id, () => setText(""));
  const rev = useRef<number | null>(null), pulling = useRef(false), sending = useRef(false), read = useRef(0);
  const merge = (list: MessageDto[]) => setItems((old) => { const n = new Map(old); let any = false; for (const x of list) { const o = n.get(x.id); if (!o || o.rev <= x.rev) { n.set(x.id, x); any = true; } } return any ? n : old; });
  const sync = () => setDrafts(outbox().filter((d) => d.conversationId === id));

  const pull = useCallback(async () => {
    if (pulling.current) return; pulling.current = true;
    try {
      for (let again = true; again;) {
        const first = rev.current === null, p = await api<MessagePage>(`/conversations/${id}/messages${first ? "" : `?after=${rev.current}`}`);
        // Première réponse : elle remplace les messages enregistrés, pour ne laisser ni trou ni message supprimé entre-temps.
        if (first) { setItems((old) => new Map([...[...old.values()].filter((x) => x.rev > p.rev), ...p.messages].map((x) => [x.id, x]))); setFresh(true); } else merge(p.messages);
        rev.current = p.rev; if (first) setMore(p.hasMore); again = !first && p.hasMore;
        const last = Math.max(0, ...p.messages.map((x) => x.seq));
        if (last > read.current) { read.current = last; void api(`/conversations/${id}/read`, "POST", { seq: last }).catch(() => { read.current = 0; }); }
      }
      setError("");
    } catch (e) {
      const s = (e as { status?: number }).status;
      if (s === 403 || s === 404) { dropThread(id); setItems(new Map()); }
      setError(s === 0 && saved ? offlineText() : (e as Error).message);
    } finally { pulling.current = false; }
  }, [id, saved]);
  const since = useRef(epoch()), mark = conv?.updatedAt;
  useEffect(() => { if (!fresh) return; const timer = setTimeout(() => keepThread(id, [...items.values()], more, since.current, mark), 800); return () => clearTimeout(timer); }, [fresh, items, more, id, mark]);
  const flush = useCallback(async () => {
    if (sending.current) return; sending.current = true;
    try {
      for (let d = outbox().find((x) => x.conversationId === id && !x.error); d; d = outbox().find((x) => x.conversationId === id && !x.error)) {
        const cur = d;
        try { const m = await api<MessageDto>(`/conversations/${id}/messages`, "POST", { clientId: cur.clientId, body: cur.body, fileIds: cur.files?.map((f) => f.id), announce: cur.announce }); merge([m]); saveOutbox(outbox().filter((x) => x.clientId !== cur.clientId)); }
        catch (e) { const s = e instanceof RequestError ? e.status : 0; if (s === 0 || s === 401 || s === 429 || s >= 500) break; saveOutbox(outbox().map((x) => (x.clientId === cur.clientId ? { ...x, error: (e as Error).message } : x))); }
      }
    } finally { sending.current = false; sync(); }
  }, [id]);
  useEffect(() => {
    const tick = () => { if (AppState.currentState === "active") { void pull(); void flush(); } }; tick();
    const timer = setInterval(tick, 3_000), s = AppState.addEventListener("change", tick); return () => { clearInterval(timer); s.remove(); };
  }, [pull, flush]);

  const act = async (fn: () => Promise<unknown>) => { try { await fn(); await pull(); } catch (e) { setError((e as Error).message); } };
  const names = (ids: string[]) => ids.map((x) => (x === me?.membershipId ? t("Vous") : people.find((y) => y.id === x)?.name)).filter(Boolean).join(", ");
  const react = (m: MessageDto, emoji: string) => { setMenu(null); void act(() => api(`/messages/${m.id}/reactions`, "POST", { emoji })); };
  const ready = !att.busy && (!!text.trim() || att.list.some((x) => x.file));
  const send = () => { const body = text.trim(); if (!ready) return; saveOutbox([...outbox(), { clientId: randomUUID(), conversationId: id, body, at: new Date().toISOString(), files: att.take(), announce }]); setText(""); setAnnounce(false); sync(); void flush(); };
  // Le vocal part seul une fois envoyé au stockage ; en cas d'échec, « réessayer » le relance.
  useEffect(() => { if (voice !== "sending") return; if (!att.list.length) setVoice(""); else if (ready) { setVoice(""); send(); } });
  const sorted = [...items.values()].sort((a, b) => b.seq - a.seq), known = new Set(sorted.map((x) => x.clientId));
  const rows: Row[] = [
    ...drafts.filter((d) => !known.has(d.clientId)).reverse().map((d) => ({ key: d.clientId, at: d.at, name: me?.user.name ?? "", own: true, body: d.body, files: d.files ?? [], draft: d })),
    ...sorted.map((m) => ({ key: m.clientId, at: m.createdAt, name: m.senderName, own: m.senderId === me?.membershipId, body: m.body, files: m.files, m })),
  ];
  const older = async () => { const min = sorted[sorted.length - 1]?.seq; if (!more || !min) return; setMore(false); try { const p = await api<MessagePage>(`/conversations/${id}/messages?before=${min}`); merge(p.messages); setMore(p.hasMore); } catch { setMore(true); } };
  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"} keyboardVerticalOffset={header}>
      <Stack.Screen options={{ title: `${channel || conv?.kind === "CHANNEL" ? "# " : ""}${name ?? conv?.name ?? ""}`, headerRight: () => <View style={{ flexDirection: "row", gap: 20 }}><Pressable accessibilityLabel={t("Appel audio")} hitSlop={10} onPress={() => void startMeeting({ kind: "CALL", conversationId: id, audioOnly: true })}><Ionicons name="call-outline" size={23} color={BRAND} /></Pressable><Pressable accessibilityLabel={t("Appel vidéo")} hitSlop={10} onPress={() => void startMeeting({ kind: "CALL", conversationId: id, audioOnly: false })}><Ionicons name="videocam-outline" size={25} color={BRAND} /></Pressable></View> }} />
      {!!error && <Notice>{error}</Notice>}
      <Pins id={id} joined={joined} act={act} mark={sorted.filter((m) => m.pinned).map((m) => m.id).join()} />
      <FlatList inverted data={rows} keyExtractor={(r) => r.key} onEndReached={() => void older()} contentContainerStyle={{ padding: 14, gap: 4 }} keyboardShouldPersistTaps="handled" renderItem={({ item: r, index }) => {
        const prev = rows[index + 1], newDay = !prev || dayLabel(prev.at) !== dayLabel(r.at), head = newDay || prev.name !== r.name || !!r.m?.announce;
        return (
          <View>
            {newDay && <T soft size={12} style={{ textAlign: "center", marginVertical: 12 }}>{dayLabel(r.at)}</T>}
            <View style={{ flexDirection: "row", gap: 10, marginTop: head ? 10 : 0 }}>
              <View style={{ width: 36 }}>{head && <Avatar name={r.name} id={r.m?.senderId ?? me?.membershipId} size={36} />}</View>
              <View style={{ flex: 1, alignItems: "flex-start" }}>
                {head && <T size={13} bold style={{ marginBottom: 3 }}>{r.name} <T soft size={12}>{time(r.at)}</T></T>}
                {r.m?.pinned && <View style={{ flexDirection: "row", alignItems: "center", gap: 4, marginBottom: 3 }}><Ionicons name="pin" size={12} color={c.soft} /><T soft size={12}>{t("Épinglé")}</T></View>}
                {r.m?.report && <ReportInfo r={r.m.report} sentAt={r.m.createdAt} />}
                {r.m?.announce && <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 4 }}><Ionicons name="megaphone" size={15} color={BRAND} /><T size={13} bold style={{ color: c.link }}>{t("Annonce")}</T></View>}
                {r.m?.poll && !r.m.deleted ? <Pressable onLongPress={() => setMenu(r.m!)} style={{ alignSelf: "stretch" }}><PollCard m={r.m} canVote={joined} canClose={r.own || (conv?.kind === "CHANNEL" && conv.canManage)} names={names} act={act} /></Pressable> :
                <Pressable disabled={!r.m || r.m.deleted || !joined} onLongPress={() => setMenu(r.m!)} accessibilityHint={r.m && !r.m.deleted ? t("Appui long pour réagir ou épingler") : undefined} style={{ backgroundColor: r.own ? c.tint : c.surface, borderRadius: 14, paddingHorizontal: 13, paddingVertical: 9, opacity: r.draft ? 0.65 : 1, maxWidth: "96%" }}>
                  {!r.body && r.files.length && !r.m?.deleted ? null : r.m?.kind === "CALL" ? <View style={{ gap: 8 }}><T>{r.m.call?.live ? t("Appel en cours") : t("Appel terminé")}</T>{r.m.call?.live && <Button title={t("Rejoindre")} onPress={() => void openRoom(r.m!.call!.code)} />}</View> : <T soft={r.m?.deleted}>{r.m?.deleted ? t("Message supprimé") : plain(r.body)}{r.m?.edited && !r.m.deleted ? <T soft size={11}>{` ${t("(modifié)")}`}</T> : null}</T>}
                  {r.files.map((f) => f.audio ? <VoicePlayer key={f.id} file={f} onHeard={r.m?.announce && !r.own && joined && !r.m.announce.mine ? () => void act(() => confirmAnnouncement(r.m!.id)) : undefined} /> : <Pressable key={f.id} accessibilityRole="button" accessibilityLabel={t`Ouvrir ${f.name}`} onPress={() => void api<{ url: string }>(`/files/${f.id}`).then((x) => Linking.openURL(x.url)).catch((e: Error) => setError(e.message))} style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 6 }}><Ionicons name={f.image ? "image-outline" : "document-outline"} size={20} color={BRAND} /><T>{f.name} ({size(f.size)})</T></Pressable>)}
                </Pressable>}
                {r.m?.announce && <AnnounceStatus m={r.m} own={r.own} joined={joined} names={names} act={act} />}
                {!!r.m?.reactions.length && <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 4 }}>{r.m.reactions.map((x) => { const on = !!me && x.by.includes(me.membershipId); return <Pressable key={x.emoji} accessibilityRole="button" accessibilityLabel={`${x.emoji} ${x.by.length} : ${names(x.by)}`} hitSlop={6} disabled={!joined} onPress={() => react(r.m!, x.emoji)} style={{ borderWidth: 1, borderColor: on ? BRAND : c.line, backgroundColor: on ? c.tint : c.surface, borderRadius: 14, paddingHorizontal: 9, paddingVertical: 3 }}><T size={13}>{x.emoji} {x.by.length}</T></Pressable>; })}</View>}
                {r.draft && <T size={12} soft onPress={r.draft.error ? () => { saveOutbox(outbox().filter((x) => x.clientId !== r.draft!.clientId)); setText(r.draft!.body); sync(); } : undefined}>{r.draft.error ? `${r.draft.error} ${t("Touchez pour corriger.")}` : t("En attente d'envoi")}</T>}
              </View>
            </View>
          </View>
        );
      }} />
      {joined && <ScheduledBar id={id} act={act} onEdit={setText} />}
      {announce && <View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14, paddingVertical: 10, backgroundColor: c.tint }}><Ionicons name="megaphone" size={18} color={BRAND} /><T size={13} style={{ flex: 1 }}><T size={13} bold>{t("Annonce")}</T>{" · "}{t("chaque membre devra confirmer. Écrivez ou enregistrez un vocal.")}</T><Pressable accessibilityRole="button" accessibilityLabel={t("Annuler l'annonce")} hitSlop={12} onPress={() => setAnnounce(false)}><Ionicons name="close" size={20} color={c.soft} /></Pressable></View>}
      {att.list.length > 0 && <View style={{ backgroundColor: c.surface, borderTopWidth: 1, borderTopColor: c.line, paddingHorizontal: 12, paddingTop: 8, gap: 6 }}>{att.list.map((x) => (
        <View key={x.key} style={{ flexDirection: "row", alignItems: "center", gap: 10 }}><Ionicons name="document-outline" size={20} color={BRAND} /><View style={{ flex: 1 }}><T size={14} numberOfLines={1}>{x.name}</T><T soft size={12}>{x.error ?? (x.file ? size(x.file.size) : t`Envoi… ${Math.round(x.progress * 100)} %`)}</T></View>
          {x.error && <Pressable accessibilityRole="button" accessibilityLabel={t`Réessayer ${x.name}`} hitSlop={10} onPress={() => att.retry(x)}><Ionicons name="refresh" size={22} color={BRAND} /></Pressable>}
          <Pressable accessibilityRole="button" accessibilityLabel={t`Retirer ${x.name}`} hitSlop={10} onPress={() => att.remove(x)}><Ionicons name="close" size={22} color={c.soft} /></Pressable></View>))}</View>}
      <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 8, padding: 10, paddingBottom: Math.max(10, inset.bottom), backgroundColor: c.surface, borderTopWidth: 1, borderTopColor: c.line }}>
        {voice === "recording" ? <VoiceRecorder onCancel={() => setVoice("")} onDone={(f) => { att.voice(f); setVoice("sending"); }} /> : <>
        <Pressable accessibilityRole="button" accessibilityLabel={t("Ajouter au message")} onPress={() => setPlus(true)} style={{ width: 40, height: 48, alignItems: "center", justifyContent: "center" }}><Ionicons name="add" size={28} color={c.soft} /></Pressable>
        <TextInput multiline value={text} onChangeText={setText} maxLength={4000} placeholder={t("Écrire un message")} placeholderTextColor={c.soft} accessibilityLabel={t("Écrire un message")} style={{ flex: 1, maxHeight: 120, borderRadius: 12, borderWidth: 1, borderColor: c.line, paddingHorizontal: 14, paddingVertical: 11, fontSize: 16, color: c.ink }} />
        {me?.filesEnabled && !text.trim() && !att.list.length ? <Pressable accessibilityRole="button" accessibilityLabel={t("Enregistrer un message vocal")} onPress={() => setVoice("recording")} style={{ width: 48, height: 48, borderRadius: 12, backgroundColor: BRAND, alignItems: "center", justifyContent: "center" }}><Ionicons name="mic" size={22} color="#fff" /></Pressable> :
        <Pressable accessibilityRole="button" accessibilityLabel={t("Envoyer")} onPress={send} disabled={!ready} style={{ width: 48, height: 48, borderRadius: 12, backgroundColor: BRAND, opacity: ready ? 1 : 0.5, alignItems: "center", justifyContent: "center" }}><Ionicons name="send" size={20} color="#fff" /></Pressable>}
        </>}
      </View>
      <Sheet title={t("Ajouter au message")} open={plus} onClose={() => setPlus(false)}>
        {me?.filesEnabled && <SheetRow icon="attach" label={t("Joindre un fichier")} onPress={() => { setPlus(false); void att.pick().catch(() => setError(t("Impossible d'ouvrir vos fichiers."))); }} />}
        {conv?.canAnnounce && <SheetRow icon="megaphone-outline" label={t("Faire une annonce")} onPress={() => { setPlus(false); setAnnounce(true); }} />}
        <SheetRow icon="stats-chart-outline" label={t("Créer un sondage")} onPress={() => { setPlus(false); router.push({ pathname: "/sondage", params: { id } }); }} />
        <SheetRow icon="time-outline" label={t("Programmer l'envoi")} onPress={() => { setPlus(false); router.push({ pathname: "/programmer", params: { id, texte: text } }); }} />
      </Sheet>
      <Sheet open={!!menu} onClose={() => setMenu(null)}>{menu && <>
        <View style={{ flexDirection: "row", justifyContent: "space-between", paddingHorizontal: 14, paddingBottom: 8 }}>{EMOJI.map((e) => <Pressable key={e} accessibilityRole="button" accessibilityLabel={t`Réagir ${e}`} onPress={() => react(menu, e)} style={({ pressed }) => ({ width: 50, height: 50, borderRadius: 25, alignItems: "center", justifyContent: "center", backgroundColor: pressed ? c.tint : c.muted })}><T size={24}>{e}</T></Pressable>)}</View>
        <SheetRow icon={menu.pinned ? "remove-circle-outline" : "pin-outline"} label={menu.pinned ? t("Détacher") : t("Épingler")} onPress={() => { const m = menu; setMenu(null); void act(() => api(`/messages/${m.id}/pin`, "POST", { pinned: !m.pinned })); }} />
        {!!menu.body && <SheetRow icon="copy-outline" label={t("Copier ou partager le texte")} onPress={() => { const message = plain(menu.body); setMenu(null); void Share.share({ message }).catch(() => {}); }} />}
      </>}</Sheet>
    </KeyboardAvoidingView>
  );
}

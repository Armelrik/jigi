import { Ionicons } from "@expo/vector-icons";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useHeaderHeight } from "expo-router/react-navigation";
import { useState } from "react";
import { FlatList, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Switch, TextInput, View } from "react-native";
import { REPEAT_MAX, type Repeat } from "../../src/domain/calendar";
import type { MeetingDto, Person, TeamDto } from "../../src/lib/types";
import { api } from "@/api";
import { dayLabel } from "@/format";
import { shareMeeting } from "@/meeting";
import { Month, useMonth } from "@/month";
import { useSession } from "@/session";
import { Avatar, BRAND, Button, Notice, T, useColors } from "@/ui";
import { usePoll } from "@/use-poll";
import { t } from "@/i18n";

type Option = { value: string; label: string };
const two = (n: number) => String(n).padStart(2, "0"), length = (d: number) => (d < 60 ? t`${d} min` : `${Math.floor(d / 60)} h${d % 60 ? ` ${two(d % 60)}` : ""}`);
const DURATIONS = [15, 30, 45, 60, 90, 120], TIMES = Array.from({ length: 96 }, (_, i) => `${two(Math.floor(i / 4))}:${two((i % 4) * 15)}`), ROW = 50;
const with_ = (list: string[], v: string) => (list.includes(v) ? list : [...list, v].sort());

/** Choix dans une liste, ouverte par-dessus l'écran sur la valeur actuelle. */
function Pick({ label, value, options, onChange }: { label: string; value: string; options: Option[]; onChange: (v: string) => void }) {
  const c = useColors(), [open, setOpen] = useState(false), at = Math.max(0, options.findIndex((o) => o.value === value));
  return <View style={{ flex: 1, gap: 6 }}><T size={14} bold>{label}</T>
    <Pressable accessibilityRole="button" accessibilityLabel={`${label} : ${options[at]?.label ?? ""}`} onPress={() => setOpen(true)} style={{ minHeight: 50, flexDirection: "row", alignItems: "center", borderWidth: 1, borderColor: c.line, borderRadius: 12, paddingHorizontal: 12, backgroundColor: c.surface }}><T size={16} style={{ flex: 1 }}>{options[at]?.label}</T><Ionicons name="chevron-down" size={18} color={c.soft} /></Pressable>
    <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}><View style={{ flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(6,10,22,0.55)" }}><Pressable accessibilityRole="button" accessibilityLabel={t("Fermer")} onPress={() => setOpen(false)} style={{ flex: 1 }} />
      <View accessibilityViewIsModal style={{ maxHeight: "60%", backgroundColor: c.surface, borderTopLeftRadius: 18, borderTopRightRadius: 18, paddingTop: 16, paddingBottom: 28 }}><T bold size={17} style={{ paddingHorizontal: 20, paddingBottom: 8 }}>{label}</T>
        <FlatList data={options} keyExtractor={(o) => o.value} getItemLayout={(_, i) => ({ length: ROW, offset: ROW * i, index: i })} initialScrollIndex={options.length > 8 ? Math.max(0, at - 2) : 0}
          renderItem={({ item: o }) => { const on = o.value === value; return <Pressable accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={o.label} onPress={() => { onChange(o.value); setOpen(false); }} style={({ pressed }) => ({ height: ROW, flexDirection: "row", alignItems: "center", paddingHorizontal: 20, backgroundColor: pressed ? c.muted : on ? c.tint : undefined })}><T size={16} bold={on} style={{ flex: 1 }}>{o.label}</T>{on && <Ionicons name="checkmark" size={20} color={c.link} />}</Pressable>; }} /></View></View></Modal></View>;
}

/** Planifier une réunion, ou modifier la sienne (paramètre `id`). L'heure est celle du téléphone. */
export default function Plan() {
  const p = useLocalSearchParams<{ id?: string; jour?: string; titre?: string; debut?: string; duree?: string; description?: string }>(), c = useColors(), router = useRouter(), header = useHeaderHeight(), { me } = useSession();
  const { data: people = [] } = usePoll<Person[]>("/members", 120_000), { data: teams = [] } = usePoll<TeamDto[]>("/teams", 120_000);
  const [start] = useState(() => { if (p.debut) return new Date(p.debut); const soon = new Date(Date.now() + 3_600_000); soon.setMinutes(0, 0, 0); const at = p.jour ? new Date(`${p.jour}T09:00:00`) : soon; return at > soon ? at : soon; });
  const m = useMonth(() => start), [hour, setHour] = useState(`${two(start.getHours())}:${two(start.getMinutes())}`), [min, setMin] = useState(p.duree ?? "30"), [title, setTitle] = useState(p.titre ?? ""), [description, setDescription] = useState(p.description ?? "");
  const [every, setEvery] = useState<"" | Repeat>(""), [count, setCount] = useState("12"), [team, setTeam] = useState(""), [picked, setPicked] = useState<string[]>([]), [guests, setGuests] = useState(""), [lobby, setLobby] = useState(true), [sensitive, setSensitive] = useState(false);
  const [error, setError] = useState(""), [busy, setBusy] = useState(false), [done, setDone] = useState<{ title: string; url: string; sent: number } | null>(null);
  const mine = teams.filter((x) => x.mine), inTeam = new Set(teams.find((x) => x.id === team)?.members.map((x) => x.id)), others = people.filter((x) => x.id !== me?.membershipId), zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const save = async () => {
    const [h = 0, mn = 0] = hour.split(":").map(Number), at = new Date(m.day.getFullYear(), m.day.getMonth(), m.day.getDate(), h, mn), base = { title: title.trim(), description: description.trim(), durationMin: Number(min) };
    if (!base.title) return setError(t("Indiquez le sujet de la réunion."));
    const moved = at.getTime() !== new Date(start).setSeconds(0, 0);
    if ((!p.id || moved) && at.getTime() < Date.now()) return setError(t("Choisissez une heure à venir."));
    setBusy(true); setError("");
    try {
      if (p.id) { await api(`/meetings/${p.id}`, "PATCH", { ...base, ...(moved ? { startAt: at.toISOString() } : {}) }); router.back(); return; }
      const r = await api<{ meeting: MeetingDto; emailsSent: number }>("/meetings", "POST", { kind: "SCHEDULED", ...base, startAt: at.toISOString(), inviteeIds: picked, ...(team ? { teamId: team } : {}), ...(every ? { repeat: { every, count: Number(count), timezone: zone } } : {}), guestEmails: every ? [] : guests.split(/[\s,;]+/).filter(Boolean), lobby, recordable: !sensitive });
      setDone({ title: r.meeting.title, url: r.meeting.url, sent: r.emailsSent });
    } catch (e) { setError((e as Error).message); }
    setBusy(false);
  };
  if (done) return <ScrollView contentContainerStyle={{ padding: 20, gap: 16 }}><Ionicons name="checkmark-circle" size={48} color={BRAND} /><T size={22} bold accessibilityRole="header">{t("Réunion planifiée")}</T><T soft>{done.sent ? t`${done.sent} e-mail${done.sent > 1 ? "s" : ""} d'invitation envoyé${done.sent > 1 ? "s" : ""}. ` : ""}{t("Partagez ce lien avec les participants externes :")}</T><T selectable style={{ color: c.link }}>{done.url}</T><Button title={t("Partager le lien")} onPress={() => void shareMeeting(done.title, done.url)} /><Button tone="soft" title={t("Terminé")} onPress={() => router.back()} /></ScrollView>;
  const input = { minHeight: 50, borderWidth: 1, borderColor: c.line, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16, color: c.ink, backgroundColor: c.surface } as const;
  const toggle = (label: string, value: boolean, set: (v: boolean) => void) => <View style={{ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 44 }}><T style={{ flex: 1 }}>{label}</T><Switch accessibilityLabel={label} value={value} onValueChange={set} trackColor={{ true: BRAND }} /></View>;
  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"} keyboardVerticalOffset={header}>
      <Stack.Screen options={{ title: p.id ? t("Modifier la réunion") : t("Planifier une réunion") }} />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 18, paddingBottom: 40 }}>
        <View style={{ gap: 6 }}><T size={14} bold>{t("Sujet")}</T><TextInput accessibilityLabel={t("Sujet")} value={title} onChangeText={setTitle} maxLength={120} returnKeyType="done" style={input} /></View>
        <View style={{ gap: 6 }}><T size={14} bold>{t("Date")}</T><T soft size={14}>{dayLabel(m.day.toISOString()).replace(/^./, (x) => x.toUpperCase())}</T><Month {...m} min={new Date()} /></View>
        <View style={{ flexDirection: "row", gap: 12 }}><Pick label={t("Heure")} value={hour} onChange={setHour} options={with_(TIMES, hour).map((v) => ({ value: v, label: v }))} /><Pick label={t("Durée")} value={min} onChange={setMin} options={[...new Set([...DURATIONS, Number(min)])].sort((a, b) => a - b).map((d) => ({ value: String(d), label: length(d) }))} /></View>
        <T soft size={12} style={{ marginTop: -10 }}>{t("Heure de votre appareil (")}{zone}).</T>
        {!p.id && <>
          <View style={{ flexDirection: "row", gap: 12 }}><Pick label={t("Répétition")} value={every} onChange={(v) => { setEvery(v as Repeat); setCount(v === "WORKDAYS" ? "20" : "12"); }} options={[{ value: "", label: t("Une seule fois") }, { value: "WORKDAYS", label: t("Du lundi au vendredi") }, { value: "WEEKLY", label: t("Chaque semaine") }, { value: "BIWEEKLY", label: t("Toutes les deux semaines") }]} />{!!every && <Pick label={t("Nombre de dates")} value={count} onChange={setCount} options={Array.from({ length: REPEAT_MAX - 1 }, (_, i) => ({ value: String(i + 2), label: String(i + 2) }))} />}</View>
          {mine.length > 0 && <Pick label={t("Équipe conviée")} value={team} onChange={setTeam} options={[{ value: "", label: t("Aucune") }, ...mine.map((x) => ({ value: x.id, label: x.name }))]} />}
          {others.length > 0 && <View style={{ gap: 6 }}><T size={14} bold>{t("Collègues")}</T><View style={{ borderWidth: 1, borderColor: c.line, borderRadius: 12, backgroundColor: c.surface }}>{others.map((x, i) => { const locked = inTeam.has(x.id), on = locked || picked.includes(x.id); return <Pressable key={x.id} accessibilityRole="checkbox" accessibilityState={{ checked: on, disabled: locked }} accessibilityLabel={x.name} disabled={locked} onPress={() => setPicked(on ? picked.filter((y) => y !== x.id) : [...picked, x.id])} style={{ flexDirection: "row", alignItems: "center", gap: 12, padding: 10, borderTopWidth: i ? 1 : 0, borderTopColor: c.line, opacity: locked ? 0.6 : 1 }}><Avatar name={x.name} id={x.id} size={34} /><T style={{ flex: 1 }}>{x.name}</T><Ionicons name={on ? "checkbox" : "square-outline"} size={24} color={on ? BRAND : c.soft} /></Pressable>; })}</View></View>}
          {!every && <View style={{ gap: 6 }}><T size={14} bold>{t("Invités externes (facultatif)")}</T><TextInput accessibilityLabel={t("Invités externes (facultatif)")} value={guests} onChangeText={setGuests} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} style={input} /><T soft size={12}>{t("Adresses e-mail séparées par des virgules. Aucun compte n'est nécessaire pour eux.")}</T></View>}
        </>}
        <View style={{ gap: 6 }}><T size={14} bold>{t("Description (facultatif)")}</T><TextInput accessibilityLabel={t("Description (facultatif)")} value={description} onChangeText={setDescription} multiline maxLength={2000} style={[input, { minHeight: 80, textAlignVertical: "top" }]} /></View>
        {!p.id && toggle(t("Salle d'attente pour les invités externes"), lobby, setLobby)}{!p.id && me?.recordingEnabled && toggle(t("Réunion sensible : interdire l'enregistrement"), sensitive, setSensitive)}
        {!!p.id && <T soft size={13}>{t("Les collègues invités sont prévenus. Si la date change, ils doivent répondre à nouveau ; prévenez vous-même les invités externes.")}</T>}
        {!!error && <Notice>{error}</Notice>}<Button title={p.id ? t("Enregistrer") : t("Planifier")} disabled={busy} onPress={() => void save()} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

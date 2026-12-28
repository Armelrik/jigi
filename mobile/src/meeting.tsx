import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Alert, Pressable, Share, View } from "react-native";
import type { MeetingDto, RoomMessage } from "../../src/lib/types";
import { api } from "@/api";
import { openRoom } from "@/call";
import { dayLabel, time } from "@/format";
import { Sheet } from "@/sheet";
import { BRAND, Button, GREEN, Notice, RED, T, useColors } from "@/ui";
import { usePoll } from "@/use-poll";
import { t } from "@/i18n";

/** Discussion écrite pendant la réunion, relue après coup. */
function ChatLog({ m, onClose }: { m: MeetingDto; onClose: () => void }) {
  const { data, error } = usePoll<RoomMessage[]>(`/meetings/${m.id}/messages`, 60_000);
  return <Sheet title={t`Discussion · ${m.title}`} open onClose={onClose}>{!!error && <Notice>{error}</Notice>}{data?.map((x) => <View key={x.id} style={{ paddingHorizontal: 20, paddingVertical: 8, gap: 2 }}><T soft size={12}><T size={12} bold>{x.own ? t("Vous") : x.name}</T> · {time(x.at)}</T><T selectable>{x.text}</T></View>)}</Sheet>;
}
/** Bouton d'ouverture de cette discussion, absent si rien n'a été écrit. */
export function ChatButton({ m }: { m: MeetingDto }) {
  const c = useColors(), [open, setOpen] = useState(false), label = `${t("Discussion de la réunion")} (${m.messages})`;
  if (!m.messages) return null;
  return <><Pressable accessibilityRole="button" onPress={() => setOpen(true)} style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 6, minHeight: 44, opacity: pressed ? 0.6 : 1 })}><Ionicons name="chatbubble-ellipses-outline" size={17} color={c.link} /><T size={14} bold style={{ color: c.link }}>{label}</T></Pressable>{open && <ChatLog m={m} onClose={() => setOpen(false)} />}</>;
}
export const shareMeeting = (title: string, url: string) => Share.share({ message: `${title}\n${url}` }).catch(() => {});
const end = (m: MeetingDto) => new Date(new Date(m.startAt).getTime() + m.durationMin * 60_000).toISOString();

/** Réunion : réponse, entrée dans la salle, partage, et gestion pour l'organisateur. `day` : affiche aussi la date. */
export function MeetingCard({ m, day, onChange }: { m: MeetingDto; day?: boolean; onChange: () => void }) {
  const c = useColors(), router = useRouter(), [busy, setBusy] = useState(false), live = m.state === "LIVE", past = m.state === "ENDED" || m.state === "CANCELED", mine = m.isHost && m.state === "SCHEDULED";
  const act = async (fn: () => Promise<unknown>) => { if (busy) return; setBusy(true); try { await fn(); onChange(); } catch (e) { Alert.alert(t("Une erreur est survenue."), (e as Error).message); } finally { setBusy(false); } };
  const cancel = (following: boolean) => void act(() => api(`/meetings/${m.id}${following ? "?suivantes" : ""}`, "DELETE"));
  const ask = () => Alert.alert(t("Annuler cette réunion ?"), t("Le lien ne fonctionnera plus et les participants seront prévenus."), [
    { text: t("Garder"), style: "cancel" }, { text: m.series ? t("Annuler cette date") : t("Annuler la réunion"), style: "destructive", onPress: () => cancel(false) }, ...(m.series ? [{ text: t("Celle-ci et les suivantes"), style: "destructive" as const, onPress: () => cancel(true) }] : []),
  ]);
  const small = (label: string, icon: keyof typeof Ionicons.glyphMap, onPress: () => void, color = c.link) => <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 6, minHeight: 44, paddingRight: 14, opacity: pressed ? 0.6 : 1 })}><Ionicons name={icon} size={17} color={color} /><T size={14} bold style={{ color }}>{label}</T></Pressable>;
  return (
    <View style={{ backgroundColor: c.surface, borderColor: c.line, borderWidth: 1, borderRadius: 14, padding: 14, gap: 10, opacity: past ? 0.75 : 1 }}>
      <View style={{ gap: 2 }}><T bold style={m.state === "CANCELED" || m.myResponse === "DECLINED" ? { textDecorationLine: "line-through" } : undefined}>{m.title}</T>
        <T soft size={13}>{day ? `${dayLabel(m.startAt)} · ` : ""}{time(m.startAt)} – {time(end(m))}{m.series ? ` · ${t("Réunion répétée")}` : ""}{m.state === "CANCELED" ? ` · ${t("Annulée")}` : ""}</T>
        {live && <T size={13} bold style={{ color: GREEN }}>{t("En cours")}</T>}{!m.isHost && <T soft size={13}>{t("Organisée par")} {m.hostName}</T>}</View>
      {!past && !!m.myResponse && !m.isHost && <View accessibilityRole="radiogroup" accessibilityLabel={t("Votre réponse")} style={{ flexDirection: "row", gap: 8 }}>{([["ACCEPTED", t("Je viens")], ["TENTATIVE", t("Peut-être")], ["DECLINED", t("Non")]] as const).map(([v, label]) => { const on = m.myResponse === v; return <Pressable key={v} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={label} disabled={busy} onPress={() => void act(() => api(`/meetings/${m.id}/rsvp`, "POST", { response: v }))} style={{ flex: 1, minHeight: 44, alignItems: "center", justifyContent: "center", borderRadius: 10, borderWidth: 1, borderColor: on ? BRAND : c.line, backgroundColor: on ? c.tint : undefined }}><T size={14} bold={on} style={on ? { color: c.link } : undefined}>{label}</T></Pressable>; })}</View>}
      {!past && <Button tone={live ? "primary" : "soft"} title={m.isHost && !live ? t("Démarrer") : t("Rejoindre")} onPress={() => void openRoom(m.code)} />}
      {!past && <View style={{ flexDirection: "row", flexWrap: "wrap" }}>{small(t("Partager"), "share-outline", () => void shareMeeting(m.title, m.url))}{mine && small(t("Modifier"), "create-outline", () => router.push({ pathname: "/planifier", params: { id: m.id, titre: m.title, debut: m.startAt, duree: String(m.durationMin), description: m.description ?? "" } }))}{mine && small(t("Annuler"), "close-circle-outline", ask, RED)}</View>}
      {past && <ChatButton m={m} />}
      {past && m.recordings > 0 && small(t("Enregistrement et compte rendu"), "document-text-outline", () => router.push({ pathname: "/reunion/[id]", params: { id: m.id } }))}
    </View>
  );
}

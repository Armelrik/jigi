import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, View } from "react-native";
import type { MessageDto, PendingAnnouncementDto } from "../../src/lib/types";
import { api } from "@/api";
import { dayLabel, time } from "@/format";
import { BRAND, Button, T, useColors } from "@/ui";
import { usePoll } from "@/use-poll";
import { t } from "@/i18n";

export const confirmAnnouncement = (id: string) => api(`/messages/${id}/confirm`, "POST", {});
/** Suivi sous une annonce : bouton pour les membres ; noms pour l'auteur et les responsables. */
export function AnnounceStatus({ m, own, joined, names, act }: { m: MessageDto; own: boolean; joined: boolean; names: (ids: string[]) => string; act: (fn: () => Promise<unknown>) => Promise<void> }) {
  const a = m.announce!, c = useColors(), [busy, setBusy] = useState(false), [open, setOpen] = useState(false);
  return (
    <View style={{ alignSelf: "stretch", gap: 6, marginTop: 6 }}>
      {!own && joined && (a.mine ? <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}><Ionicons name="checkmark-done" size={18} color={c.link} /><T size={13} bold style={{ color: c.link }}>{t("Vous avez confirmé")}</T></View>
        : <><Button title={t("J'ai bien reçu")} disabled={busy} onPress={() => { setBusy(true); void act(() => confirmAnnouncement(m.id)).finally(() => setBusy(false)); }} /><T soft size={12}>{m.files.some((f) => f.audio) ? t("Ou écoutez le message jusqu'au bout.") : t("L'auteur et les responsables verront votre nom.")}</T></>)}
      <Pressable accessibilityRole={a.waiting ? "button" : undefined} accessibilityState={a.waiting ? { expanded: open } : undefined} disabled={!a.waiting} hitSlop={8} onPress={() => setOpen(!open)}><T size={13} soft={!a.waiting} style={a.waiting ? { color: c.link } : undefined}>{t`${a.done} sur ${a.total} ont confirmé`}</T></Pressable>
      {open && a.waiting && a.confirmed && <View style={{ backgroundColor: c.muted, borderRadius: 10, padding: 12, gap: 8 }}>{!!a.waiting.length && <View><T size={13} bold>{t`En attente (${a.waiting.length})`}</T><T size={13}>{names(a.waiting)}</T></View>}{!!a.confirmed.length && <View><T size={13} bold>{t`Confirmé (${a.confirmed.length})`}</T><T size={13}>{names(a.confirmed)}</T></View>}</View>}
    </View>
  );
}
/** Accueil : les annonces que la personne n'a pas encore confirmées. */
export function PendingAnnouncements() {
  const { data = [] } = usePoll<PendingAnnouncementDto[]>("/announcements", 60_000), c = useColors(), router = useRouter();
  return <>{data.map((a) => <Pressable key={a.id} accessibilityRole="button" onPress={() => router.push({ pathname: "/conversation/[id]", params: { id: a.conversationId, name: a.where.replace(/^#/, ""), channel: a.where.startsWith("#") ? "1" : "" } })} style={{ flexDirection: "row", alignItems: "center", gap: 12, padding: 14, borderRadius: 14, borderWidth: 1, borderColor: BRAND, backgroundColor: c.surface }}><Ionicons name="megaphone-outline" size={24} color={BRAND} /><View style={{ flex: 1 }}><T bold>{t`Annonce de ${a.sender}`}</T><T numberOfLines={2} size={14}>{a.excerpt || (a.voice ? t("Message vocal") : t("Fichier"))}</T><T soft size={12}>{a.where} · {dayLabel(a.at)} {time(a.at)}</T></View><Ionicons name="chevron-forward" size={20} color={c.soft} /></Pressable>)}</>;
}

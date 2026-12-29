import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { Alert, FlatList, Pressable, RefreshControl, View } from "react-native";
import { period } from "../../src/domain/report";
import type { FieldReportDto, SiteDto } from "../../src/lib/types";
import { api } from "@/api";
import { dropPending, retryPending, usePending, type Pending } from "@/field";
import { dayLabel, time } from "@/format";
import { Pick } from "@/pick";
import { Problem, ReportInfo, ReportPhotos } from "@/report";
import { useSession } from "@/session";
import { Avatar, Button, Notice, T, useColors } from "@/ui";
import { usePoll } from "@/use-poll";
import { VoicePlayer } from "@/voice";
import { t } from "@/i18n";

interface Page { reports: FieldReportDto[]; more: boolean }
/** Rapports de terrain, par jour, avec ceux qui attendent encore le réseau. */
export default function Field() {
  const { me } = useSession(), c = useColors(), router = useRouter(), sites = usePoll<SiteDto[]>("/sites", 60_000), [site, setSite] = useState(""), [when, setWhen] = useState(""), waiting = usePending(), [older, setOlder] = useState<Page | null>(null), [error, setError] = useState("");
  const query = useMemo(() => { const q = [site && `site=${site}`, when && `du=${encodeURIComponent(period(when).from!.toISOString())}`].filter(Boolean).join("&"); return `/reports${q ? `?${q}` : ""}`; }, [site, when]), list = usePoll<Page>(query, 30_000), { load } = list;
  useEffect(() => setOlder(null), [query]); useEffect(() => { void load(); }, [waiting.length, load]);
  const seen = new Set<string>(), all = [...(list.data?.reports ?? []), ...(older?.reports ?? [])].filter((r) => !seen.has(r.id) && seen.add(r.id)), more = older ? older.more : list.data?.more, open = (sites.data ?? []).some((x) => x.joined && !x.archived);
  const next = async () => { setError(""); try { const p = await api<Page>(`${query}${query.includes("?") ? "&" : "?"}apres=${all.at(-1)!.id}`); setOlder({ reports: [...(older?.reports ?? []), ...p.reports], more: p.more }); } catch (e) { setError((e as Error).message); } };
  const remove = (r: FieldReportDto) => Alert.alert(t("Supprimer ce rapport ?"), t("Le texte, les photos et la position seront effacés pour tout le monde."), [{ text: t("Annuler"), style: "cancel" }, { text: t("Supprimer"), style: "destructive", onPress: () => void api(`/messages/${r.id}`, "DELETE").then(() => { setOlder(null); return load(); }).catch((e: Error) => setError(e.message)) }]);
  const abandon = (p: Pending) => Alert.alert(t("Effacer ce rapport ?"), t("Il n'a pas encore été envoyé et sera perdu."), [{ text: t("Annuler"), style: "cancel" }, { text: t("Effacer"), style: "destructive", onPress: () => dropPending(p) }]);
  const card = { padding: 14, gap: 8, borderRadius: 14, borderWidth: 1, borderColor: c.line, backgroundColor: c.surface } as const;
  return (
    <FlatList data={all} keyExtractor={(r) => r.id} contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 40 }} refreshControl={<RefreshControl refreshing={list.busy} onRefresh={() => { setOlder(null); void list.refresh(); void sites.load(); }} />}
      ListHeaderComponent={<View style={{ gap: 14 }}>
        {open && <Button title={t("Nouveau rapport")} onPress={() => router.push("/rapport")} />}
        {!!sites.data?.length && <View style={{ flexDirection: "row", gap: 12 }}><Pick label={t("Site")} value={site} options={[{ value: "", label: t("Tous les sites") }, ...sites.data.map((x) => ({ value: x.id, label: x.name }))]} onChange={setSite} /><Pick label={t("Période")} value={when} options={[["", t("Toutes les dates")], ["1", t("Aujourd'hui")], ["7", t("7 derniers jours")], ["30", t("30 derniers jours")]].map(([value, label]) => ({ value: value!, label: label! }))} onChange={setWhen} /></View>}
        {!!(error || list.error) && <Notice>{error || list.error}</Notice>}
        {waiting.map((p) => <View key={p.clientId} style={{ ...card, borderStyle: "dashed" }}><View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}><Ionicons name={p.error ? "alert-circle-outline" : "cloud-upload-outline"} size={20} color={c.soft} /><T bold style={{ flex: 1 }}>{p.site}</T>{p.problem && <Problem />}</View>{!!p.body && <T numberOfLines={3}>{p.body}</T>}<T soft size={13}>{p.error ?? t("En attente d'envoi : gardez Jigi ouvert quand le réseau revient.")}</T><T soft size={12}>{dayLabel(p.at)} {time(p.at)}{p.files.length ? ` · ${t`${p.files.length} pièce${p.files.length > 1 ? "s" : ""} jointe${p.files.length > 1 ? "s" : ""}`}` : ""}</T>
          {p.error && <View style={{ flexDirection: "row", gap: 24 }}><T accessibilityRole="button" style={{ color: c.link, paddingVertical: 8 }} onPress={() => retryPending(p)}>{t("Réessayer")}</T><T accessibilityRole="button" soft style={{ paddingVertical: 8 }} onPress={() => abandon(p)}>{t("Effacer")}</T></View>}</View>)}</View>}
      ListEmptyComponent={list.data || sites.data?.length === 0 ? <T soft style={{ textAlign: "center", marginTop: 24 }}>{sites.data?.length === 0 ? t("Aucun site pour l'instant. Un responsable peut en ajouter un depuis jigi.erpkudi.com, page Terrain.") : site || when ? t("Aucun rapport trouvé") : t("Aucun rapport pour l'instant")}</T> : undefined}
      ListFooterComponent={more ? <Button tone="soft" title={t("Afficher plus")} onPress={() => void next()} /> : undefined}
      renderItem={({ item: r, index: i }) => <View style={{ gap: 10 }}>{(!i || dayLabel(all[i - 1]!.report.at) !== dayLabel(r.report.at)) && <T size={17} bold style={{ marginTop: 6 }}>{dayLabel(r.report.at)}</T>}
        <View style={card}><View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}><Avatar name={r.sender} id={r.senderId} size={36} /><T bold style={{ flex: 1 }}>{r.sender}</T><T soft size={12}>{time(r.report.at)}</T></View><ReportInfo r={r.report} sentAt={r.sentAt} />{!!r.body && <T>{r.body}</T>}{r.files.filter((f) => f.audio).map((f) => <VoicePlayer key={f.id} file={f} />)}<ReportPhotos files={r.files.filter((f) => f.image)} />
          <View style={{ flexDirection: "row", gap: 24 }}><Pressable accessibilityRole="button" hitSlop={8} onPress={() => router.push({ pathname: "/conversation/[id]", params: { id: r.conversationId, name: r.where.replace(/^#/, ""), channel: r.where.startsWith("#") ? "1" : "" } })}><T size={13} style={{ color: c.link }}>{t`Répondre dans ${r.where}`}</T></Pressable>{r.senderId === me?.membershipId && <Pressable accessibilityRole="button" hitSlop={8} onPress={() => remove(r)}><T size={13} soft>{t("Supprimer")}</T></Pressable>}</View></View></View>} />
  );
}

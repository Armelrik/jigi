import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { Image, Linking, Platform, Pressable, View } from "react-native";
import { mapUrl } from "../../src/domain/report";
import type { FileDto, ReportInfoDto } from "../../src/lib/types";
import { api } from "@/api";
import { dayLabel, time } from "@/format";
import { BRAND, RED, T, useColors } from "@/ui";
import { size, t } from "@/i18n";

/** L'application de cartes du téléphone, sinon une carte en ligne. */
const openMap = (p: { latitude: number; longitude: number }) => { const at = `${p.latitude},${p.longitude}`, url = Platform.OS === "android" ? `geo:${at}?q=${at}` : mapUrl(p); void Linking.openURL(url).catch(() => Linking.openURL(mapUrl(p))); };
export function Problem() { return <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}><Ionicons name="warning" size={15} color={RED} /><T size={13} bold style={{ color: RED }}>{t("Problème")}</T></View>; }
export function ReportInfo({ r, sentAt }: { r: ReportInfoDto; sentAt: string }) {
  const c = useColors(), late = Date.parse(sentAt) - Date.parse(r.at) > 10 * 60_000;
  return <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: 12, rowGap: 4, marginBottom: 4 }}>
    <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}><Ionicons name="business" size={15} color={BRAND} /><T size={13} bold style={{ color: c.link }}>{r.site}</T></View>{r.problem && <Problem />}
    {r.position && <Pressable accessibilityRole="link" hitSlop={10} onPress={() => openMap(r.position!)} style={{ flexDirection: "row", alignItems: "center", gap: 4 }}><Ionicons name="location" size={15} color={BRAND} /><T size={13} style={{ color: c.link }}>{t("Voir sur la carte")}</T>{r.position.accuracy !== null && <T soft size={12}>{t`(à ${r.position.accuracy} m près)`}</T>}</Pressable>}
    {late && <T soft size={12}>{t`Pris ${dayLabel(r.at).toLowerCase()} à ${time(r.at)}`}</T>}
  </View>;
}
/** Les photos ne sont téléchargées qu'au toucher, pour économiser les données. */
export function ReportPhotos({ files }: { files: FileDto[] }) {
  const c = useColors(), [urls, setUrls] = useState<string[] | null>(null), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const show = async () => { setBusy(true); setError(""); try { setUrls(await Promise.all(files.map((f) => api<{ url: string }>(`/files/${f.id}?apercu`).then((x) => x.url)))); } catch (e) { setError((e as Error).message); } setBusy(false); };
  if (!files.length) return null;
  if (!urls) return <Pressable accessibilityRole="button" disabled={busy} onPress={() => void show()} style={{ flexDirection: "row", alignItems: "center", gap: 10, minHeight: 48, paddingHorizontal: 12, borderRadius: 12, backgroundColor: c.muted }}><Ionicons name="images-outline" size={20} color={BRAND} /><T size={14} style={{ flex: 1 }}>{error || (busy ? t("Chargement…") : t`Voir ${files.length} photo${files.length > 1 ? "s" : ""} · ${size(files.reduce((n, f) => n + f.size, 0))}`)}</T></Pressable>;
  return <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>{urls.map((u, i) => <Pressable key={files[i]!.id} accessibilityRole="imagebutton" accessibilityLabel={t`Ouvrir ${files[i]!.name}`} onPress={() => void api<{ url: string }>(`/files/${files[i]!.id}?apercu`).then((x) => Linking.openURL(x.url)).catch((e: Error) => setError(e.message))} style={{ width: urls.length > 1 ? "48%" : "100%" }}><Image source={{ uri: u }} accessibilityIgnoresInvertColors resizeMode="cover" style={{ width: "100%", height: urls.length > 1 ? 130 : 230, borderRadius: 12, backgroundColor: c.muted }} /></Pressable>)}</View>;
}

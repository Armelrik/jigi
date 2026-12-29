import { Ionicons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import { useRouter } from "expo-router";
import { useHeaderHeight } from "expo-router/react-navigation";
import { useEffect, useRef, useState } from "react";
import { Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, Switch, TextInput, View } from "react-native";
import { FILES_PER_MESSAGE } from "../../src/domain/files";
import type { SiteDto } from "../../src/lib/types";
import { clearDraft, draft, enqueue, locate, photo, saveDraft, setWantsPosition, sound, wantsPosition, type FieldDraft, type Piece } from "@/field";
import { removeFile, stashUri } from "@/disk";
import { Pick } from "@/pick";
import { BRAND, Button, Notice, T, useColors } from "@/ui";
import { usePoll } from "@/use-poll";
import { VoiceRecorder } from "@/voice";
import { t } from "@/i18n";

export default function NewReport() {
  const c = useColors(), router = useRouter(), header = useHeaderHeight(), { data, error: failed } = usePoll<SiteDto[]>("/sites", 60_000), sites = (data ?? []).filter((x) => x.joined && !x.archived);
  const [d, setD] = useState<FieldDraft>(draft), [share, setShare] = useState(wantsPosition), [voice, setVoice] = useState(false), [busy, setBusy] = useState(""), [error, setError] = useState(""), done = useRef(false), taken = useRef<string | null>(null);
  const site = sites.find((x) => x.id === d.siteId) ?? (sites.length === 1 ? sites[0] : undefined), room = FILES_PER_MESSAGE - d.files.length;
  useEffect(() => { if (!done.current) saveDraft(d); }, [d]);
  const add = (files: Piece[]) => setD((x) => ({ ...x, files: [...x.files, ...files] }));
  const take = async (r: ImagePicker.ImagePickerResult) => {
    if (r.canceled) return; setBusy(t("Préparation des photos…"));
    try { for (const a of r.assets.slice(0, room)) add([await photo(a.uri, a.width, a.height)]); } catch { setError(t("Cette photo n'a pas pu être préparée. Essayez-en une autre.")); } setBusy("");
  };
  // Photo prise juste avant qu'Android ne ferme l'application, faute de mémoire.
  useEffect(() => { if (Platform.OS === "android") void ImagePicker.getPendingResultAsync().then((r) => { if (r && "canceled" in r) void take(r); }).catch(() => {}); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);
  const camera = async () => { setError(""); if (!(await ImagePicker.requestCameraPermissionsAsync()).granted) return setError(t("Autorisez l'appareil photo dans les réglages du téléphone.")); await ImagePicker.launchCameraAsync({ mediaTypes: ["images"], quality: 0.9 }).then(take).catch(() => setError(t("L'appareil photo n'est pas accessible."))); };
  const album = async () => { setError(""); await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], allowsMultipleSelection: true, selectionLimit: room, quality: 1 }).then(take).catch(() => setError(t("La galerie n'est pas accessible."))); };
  const send = async () => {
    if (!site) return; setError(""); const at = (taken.current ??= new Date().toISOString());
    try {
      if (share) setBusy(t("Recherche de votre position…"));
      const position = share ? await locate() : null;
      done.current = true; enqueue({ ...d, siteId: site.id }, site, at, position); router.back();
    } catch (e) { done.current = false; setError((e as Error).message); setBusy(""); }
  };
  const tile = (icon: keyof typeof Ionicons.glyphMap, label: string, onPress: () => void) => <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={!!busy || room < 1} onPress={onPress} style={({ pressed }) => ({ flex: 1, minHeight: 84, alignItems: "center", justifyContent: "center", gap: 6, borderRadius: 14, borderWidth: 1, borderColor: c.line, backgroundColor: pressed ? c.muted : c.surface, opacity: busy || room < 1 ? 0.5 : 1 })}><Ionicons name={icon} size={26} color={BRAND} /><T size={13} bold>{label}</T></Pressable>;
  const toggle = (label: string, hint: string, value: boolean, set: (v: boolean) => void) => <View style={{ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 48 }}><View style={{ flex: 1 }}><T>{label}</T>{!!hint && <T soft size={13}>{hint}</T>}</View><Switch accessibilityLabel={label} value={value} onValueChange={set} trackColor={{ true: BRAND }} /></View>;
  if (data && !sites.length) return <T soft style={{ padding: 24, textAlign: "center" }}>{t("Pour envoyer un rapport, rejoignez le canal du site.")}</T>;
  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"} keyboardVerticalOffset={header}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 18, paddingBottom: 40 }}>
        {!data && !!failed && <Notice>{failed}</Notice>}
        <View style={{ gap: 6 }}><Pick label={t("Site")} value={site?.id ?? ""} options={[...(site ? [] : [{ value: "", label: t("Choisissez un site") }]), ...sites.map((x) => ({ value: x.id, label: x.name }))]} onChange={(siteId) => setD((x) => ({ ...x, siteId }))} />{site && <T soft size={13}>{t`Lisible par les personnes qui ont accès à ${site.where}.`}</T>}</View>
        {voice ? <VoiceRecorder label={t("Garder la note vocale")} onCancel={() => setVoice(false)} onDone={(f) => { setVoice(false); void sound(f.uri).then((p) => add([p]), () => setError(t("L'enregistrement a échoué. Recommencez."))); }} />
          : <View style={{ flexDirection: "row", gap: 10 }}>{tile("camera", t("Photo"), () => void camera())}{tile("images", t("Galerie"), () => void album())}{tile("mic", t("Note vocale"), () => setVoice(true))}</View>}
        {!!d.files.length && <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>{d.files.map((f, i) => <View key={f.name} style={{ width: 96, height: 96, borderRadius: 12, overflow: "hidden", backgroundColor: c.tint, alignItems: "center", justifyContent: "center" }}>{f.mime.startsWith("image/") ? <Image source={{ uri: stashUri(f.name) }} accessibilityLabel={t`Photo ${i + 1}`} style={{ width: 96, height: 96 }} /> : <><Ionicons name="mic" size={28} color={BRAND} /><T size={12}>{t("Note vocale")}</T></>}
          <Pressable accessibilityRole="button" accessibilityLabel={f.mime.startsWith("image/") ? t`Retirer la photo ${i + 1}` : t("Retirer la note vocale")} hitSlop={10} onPress={() => { removeFile(f.name); setD((x) => ({ ...x, files: x.files.filter((y) => y.name !== f.name) })); }} style={{ position: "absolute", right: 4, top: 4, width: 28, height: 28, borderRadius: 14, backgroundColor: "rgba(6,10,22,0.7)", alignItems: "center", justifyContent: "center" }}><Ionicons name="close" size={18} color="#fff" /></Pressable></View>)}</View>}
        <View style={{ gap: 6 }}><T size={14} bold>{t("Texte (facultatif)")}</T><TextInput accessibilityLabel={t("Texte (facultatif)")} value={d.body} onChangeText={(body) => setD((x) => ({ ...x, body }))} maxLength={4000} multiline style={{ minHeight: 90, textAlignVertical: "top", borderWidth: 1, borderColor: c.line, borderRadius: 12, padding: 12, fontSize: 16, color: c.ink, backgroundColor: c.surface }} /></View>
        <View>{toggle(t("Signaler un problème"), "", d.problem, (problem) => setD((x) => ({ ...x, problem })))}{toggle(t("Joindre ma position"), t("Prise une seule fois, au moment de l'envoi. Jigi ne suit pas vos déplacements."), share, (v) => { setShare(v); setWantsPosition(v); })}</View>
        {!!error && <Notice>{error}</Notice>}<Button title={busy || t("Envoyer le rapport")} disabled={!!busy || !site || voice || (!d.body.trim() && !d.files.length)} onPress={() => void send()} />
        {(!!d.body || !!d.files.length) && !busy && <T accessibilityRole="button" soft style={{ textAlign: "center", paddingVertical: 8 }} onPress={() => { taken.current = null; setD(clearDraft(d)); }}>{t("Effacer le brouillon")}</T>}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

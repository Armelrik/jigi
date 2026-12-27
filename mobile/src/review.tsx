import { useState } from "react";
import { FlatList, Modal, Pressable, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import type { Minutes, Point } from "../../src/domain/minutes";
import type { Person } from "../../src/lib/types";
import { Avatar, BRAND, Button, T, useColors } from "@/ui";
import { usePoll } from "@/use-poll";
import { t } from "@/i18n";
import { At, PARTS } from "@/points";

type Line = Point & { key: number; who: string; days: number };
const DUE = [[0, "Sans échéance"], [1, "Demain"], [7, "Dans une semaine"], [14, "Dans deux semaines"]] as const;
const dayIn = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

/** Relecture de la proposition de l'IA par l'organisateur : rien n'est partagé avant sa validation. */
export function Review({ minutes, busy, go, send }: { minutes: Minutes; busy: boolean; go?: (ms: number) => void; send: (body: object) => void }) {
  const c = useColors(), { data: people = [] } = usePoll<Person[]>("/members", 300_000), [pick, setPick] = useState<number | null>(null);
  const [v, setV] = useState(() => { let key = 0; const of = (l: Point[]): Line[] => l.map((p) => ({ ...p, key: key++, who: "", days: 0 })); return { summary: of(minutes.summary), decisions: of(minutes.decisions), questions: of(minutes.questions), actions: of(minutes.actions) }; });
  type K = keyof typeof v;
  const set = (k: K, key: number, p: Partial<Line> | null) => setV((x) => ({ ...x, [k]: p ? x[k].map((l) => (l.key === key ? { ...l, ...p } : l)) : x[k].filter((l) => l.key !== key) }));
  const done = (approve: boolean) => { const of = (l: Line[]) => l.filter((p) => p.text.trim()).map(({ text, at }) => ({ text, at })); send({ approve, minutes: { summary: of(v.summary), decisions: of(v.decisions), questions: of(v.questions), actions: of(v.actions) }, actions: v.actions.filter((a) => a.who && a.text.trim()).map((a) => ({ title: a.text.trim().slice(0, 200), assigneeId: a.who, dueOn: a.days ? dayIn(a.days) : null })) }); };
  const chip = (on: boolean) => ({ borderWidth: 1, borderColor: on ? BRAND : c.line, backgroundColor: on ? c.tint : c.surface, borderRadius: 10, paddingHorizontal: 12, minHeight: 40, justifyContent: "center" }) as const;
  return (
    <View style={{ gap: 14 }}>
      <View style={{ gap: 4 }}><T size={18} bold>{t("Compte rendu à relire")}</T><T soft size={13}>{t("Proposition de l'IA, visible de vous seul. Vérifiez chaque point avec l'horaire, corrigez, puis validez pour la partager avec les participants.")}</T></View>
      {PARTS.map(([k, label]) => v[k].length > 0 && <View key={k} style={{ gap: 8 }}><T bold>{t(label)}</T>{v[k].map((p) => (
        <View key={p.key} style={{ backgroundColor: c.muted, borderRadius: 12, padding: 10, gap: 8 }}>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}><At ms={p.at} go={go} /><Pressable accessibilityRole="button" accessibilityLabel={t`Retirer « ${p.text} »`} hitSlop={10} onPress={() => set(k, p.key, null)}><Ionicons name="trash-outline" size={20} color={c.soft} /></Pressable></View>
          <TextInput multiline scrollEnabled={false} maxLength={1000} accessibilityLabel={t(label)} value={p.text} onChangeText={(text) => set(k, p.key, { text })} style={{ color: c.ink, backgroundColor: c.surface, borderColor: c.line, borderWidth: 1, borderRadius: 10, padding: 10, fontSize: 15, minHeight: 44 }} />
          {k === "actions" && <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}><Pressable accessibilityRole="button" onPress={() => setPick(p.key)} style={chip(!!p.who)}><T size={14}>{p.who ? t`Confié à ${people.find((x) => x.id === p.who)?.name ?? ""}` : t("Confier à…")}</T></Pressable>{!!p.who && DUE.map(([n, l]) => <Pressable key={n} accessibilityRole="radio" accessibilityState={{ checked: p.days === n }} onPress={() => set(k, p.key, { days: n })} style={chip(p.days === n)}><T size={14}>{t(l)}</T></Pressable>)}</View>}
        </View>
      ))}</View>)}
      {!PARTS.some(([k]) => v[k].length) && <T>{t("Rien d'important n'a été relevé.")}</T>}
      <Button title={t("Valider et partager")} disabled={busy} onPress={() => done(true)} /><Button tone="soft" title={t("Rejeter")} disabled={busy} onPress={() => done(false)} />
      <Modal visible={pick !== null} animationType="slide" onRequestClose={() => setPick(null)}><SafeAreaView style={{ flex: 1, backgroundColor: c.canvas }}>
        <FlatList data={[null, ...people]} keyExtractor={(p) => p?.id ?? "personne"} renderItem={({ item: p }) => <Pressable accessibilityRole="button" onPress={() => { set("actions", pick!, { who: p?.id ?? "", ...(p ? {} : { days: 0 }) }); setPick(null); }} style={{ flexDirection: "row", alignItems: "center", gap: 12, padding: 14, minHeight: 60, backgroundColor: c.surface, borderBottomWidth: 1, borderBottomColor: c.line }}>{p && <Avatar name={p.name} id={p.id} size={36} />}<T>{p?.name ?? t("Ne pas confier")}</T></Pressable>} />
        <View style={{ padding: 14 }}><Button tone="soft" title={t("Annuler")} onPress={() => setPick(null)} /></View>
      </SafeAreaView></Modal>
    </View>
  );
}

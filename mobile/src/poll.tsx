import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { Pressable, View } from "react-native";
import type { MessageDto } from "../../src/lib/types";
import { api } from "@/api";
import { BRAND, T, useColors } from "@/ui";
import { t } from "@/i18n";

type Act = (fn: () => Promise<unknown>) => Promise<void>;
export function PollCard({ m, canVote, canClose, names, act }: { m: MessageDto; canVote: boolean; canClose: boolean; names: (ids: string[]) => string; act: Act }) {
  const c = useColors(), p = m.poll!, [busy, setBusy] = useState(false), open = canVote && !p.closed, best = Math.max(...p.options.map((o) => o.votes));
  const run = async (path: string, body: unknown = {}) => { if (busy) return; setBusy(true); await act(() => api(`/messages/${m.id}/${path}`, "POST", body)); setBusy(false); };
  const choose = (id: string) => void run("vote", { optionIds: p.mine.includes(id) ? p.mine.filter((x) => x !== id) : p.multiple ? [...p.mine, id] : [id] });
  return (
    <View style={{ alignSelf: "stretch", backgroundColor: c.surface, borderColor: c.line, borderWidth: 1, borderRadius: 14, padding: 14, gap: 10 }}>
      <View style={{ gap: 2 }}><View style={{ flexDirection: "row", gap: 8 }}><Ionicons name="stats-chart" size={18} color={c.link} style={{ marginTop: 2 }} /><T bold size={16} style={{ flex: 1 }}>{m.body}</T></View><T soft size={12}>{p.multiple ? t("Plusieurs réponses possibles") : t("Une seule réponse")}{p.anonymous ? ` · ${t("vote anonyme")}` : ""}</T></View>
      {p.options.map((o) => { const mine = p.mine.includes(o.id), share = p.voters ? Math.round((o.votes / p.voters) * 100) : 0; return (
        <Pressable key={o.id} accessibilityRole={p.multiple ? "checkbox" : "radio"} accessibilityState={{ checked: mine, disabled: !open || busy }} accessibilityLabel={`${o.label} : ${o.votes}`} disabled={!open || busy} onPress={() => choose(o.id)} style={({ pressed }) => ({ minHeight: 46, justifyContent: "center", borderWidth: 1, borderColor: mine ? BRAND : c.line, borderRadius: 10, overflow: "hidden", paddingHorizontal: 12, paddingVertical: 8, opacity: pressed ? 0.7 : 1 })}>
          <View style={{ position: "absolute", top: 0, bottom: 0, left: 0, width: `${share}%`, backgroundColor: c.tint }} />
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}><Ionicons name={p.multiple ? (mine ? "checkbox" : "square-outline") : mine ? "radio-button-on" : "radio-button-off"} size={20} color={mine ? BRAND : c.soft} /><T style={{ flex: 1 }} bold={p.closed && best > 0 && o.votes === best}>{o.label}</T><T soft>{o.votes}</T></View>
          {!!o.by?.length && <T soft size={12} numberOfLines={1} style={{ paddingLeft: 30 }}>{names(o.by)}</T>}
        </Pressable>); })}
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 24 }}><T soft size={12}>{t`${p.voters} votant${p.voters > 1 ? "s" : ""}`}{p.closed ? ` · ${t("sondage terminé")}` : ""}</T>{canClose && !p.closed && <Pressable accessibilityRole="button" hitSlop={12} disabled={busy} onPress={() => void run("close")}><T size={13} bold style={{ color: c.link }}>{t("Terminer le sondage")}</T></Pressable>}</View>
    </View>
  );
}

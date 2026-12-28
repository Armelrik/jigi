import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { FlatList, Modal, Pressable, View } from "react-native";
import { T, useColors } from "@/ui";
import { t } from "@/i18n";

type Option = { value: string; label: string };
export const two = (n: number) => String(n).padStart(2, "0");
const TIMES = Array.from({ length: 96 }, (_, i) => `${two(Math.floor(i / 4))}:${two((i % 4) * 15)}`), ROW = 50;
/** Tous les quarts d'heure, plus l'heure déjà choisie. */
export const hours = (now: string): Option[] => [...new Set([...TIMES, now])].sort().map((v) => ({ value: v, label: v }));

/** Choix dans une liste, ouverte par-dessus l'écran sur la valeur actuelle. */
export function Pick({ label, value, options, onChange }: { label: string; value: string; options: Option[]; onChange: (v: string) => void }) {
  const c = useColors(), [open, setOpen] = useState(false), at = Math.max(0, options.findIndex((o) => o.value === value));
  return <View style={{ flex: 1, gap: 6 }}><T size={14} bold>{label}</T>
    <Pressable accessibilityRole="button" accessibilityLabel={`${label} : ${options[at]?.label ?? ""}`} onPress={() => setOpen(true)} style={{ minHeight: 50, flexDirection: "row", alignItems: "center", borderWidth: 1, borderColor: c.line, borderRadius: 12, paddingHorizontal: 12, backgroundColor: c.surface }}><T size={16} style={{ flex: 1 }}>{options[at]?.label}</T><Ionicons name="chevron-down" size={18} color={c.soft} /></Pressable>
    <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}><View style={{ flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(6,10,22,0.55)" }}><Pressable accessibilityRole="button" accessibilityLabel={t("Fermer")} onPress={() => setOpen(false)} style={{ flex: 1 }} />
      <View accessibilityViewIsModal style={{ maxHeight: "60%", backgroundColor: c.surface, borderTopLeftRadius: 18, borderTopRightRadius: 18, paddingTop: 16, paddingBottom: 28 }}><T bold size={17} style={{ paddingHorizontal: 20, paddingBottom: 8 }}>{label}</T>
        <FlatList data={options} keyExtractor={(o) => o.value} getItemLayout={(_, i) => ({ length: ROW, offset: ROW * i, index: i })} initialScrollIndex={options.length > 8 ? Math.max(0, at - 2) : 0}
          renderItem={({ item: o }) => { const on = o.value === value; return <Pressable accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={o.label} onPress={() => { onChange(o.value); setOpen(false); }} style={({ pressed }) => ({ height: ROW, flexDirection: "row", alignItems: "center", paddingHorizontal: 20, backgroundColor: pressed ? c.muted : on ? c.tint : undefined })}><T size={16} bold={on} style={{ flex: 1 }}>{o.label}</T>{on && <Ionicons name="checkmark" size={20} color={c.link} />}</Pressable>; }} /></View></View></Modal></View>;
}

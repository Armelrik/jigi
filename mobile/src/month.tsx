import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { addMonths, dayKey, monthGrid } from "../../src/domain/calendar";
import { WEEKDAYS } from "../../src/domain/daily";
import { BRAND, T, useColors } from "@/ui";
import { locale, t } from "@/i18n";

/** Mois en grille, du lundi au dimanche. `count` : réunions du jour, pour le point et la lecture d'écran ; `min` : premier jour possible. */
export function Month({ day, onDay, month, onMonth, count, min }: { day: Date; onDay: (d: Date) => void; month: Date; onMonth: (d: Date) => void; count?: (key: string) => number; min?: Date }) {
  const c = useColors(), days = monthGrid(month), today = dayKey(new Date()), on = dayKey(day), first = min && dayKey(min);
  const arrow = (n: number, label: string, icon: "chevron-back" | "chevron-forward") => <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={() => onMonth(addMonths(month, n))} style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}><Ionicons name={icon} size={22} color={c.link} /></Pressable>;
  return (
    <View style={{ backgroundColor: c.surface, borderColor: c.line, borderWidth: 1, borderRadius: 14, padding: 8 }}>
      <View style={{ flexDirection: "row", alignItems: "center" }}>{arrow(-1, t("Mois précédent"), "chevron-back")}<T bold size={16} accessibilityLiveRegion="polite" style={{ flex: 1, textAlign: "center", textTransform: "capitalize" }}>{month.toLocaleDateString(locale(), { month: "long", year: "numeric" })}</T>{arrow(1, t("Mois suivant"), "chevron-forward")}</View>
      <View style={{ flexDirection: "row" }}>{WEEKDAYS.map((d) => <T key={d} soft size={12} style={{ flex: 1, textAlign: "center", paddingVertical: 4 }}>{t(d)}</T>)}</View>
      {Array.from({ length: days.length / 7 }, (_, w) => <View key={w} style={{ flexDirection: "row" }}>{days.slice(w * 7, w * 7 + 7).map((d) => {
        const k = dayKey(d), n = count?.(k) ?? 0, sel = k === on, off = !!first && k < first, name = d.toLocaleDateString(locale(), { weekday: "long", day: "numeric", month: "long" });
        return <Pressable key={k} accessibilityRole="button" accessibilityState={{ selected: sel, disabled: off }} disabled={off} accessibilityLabel={count ? t`${name}, ${n} réunion${n > 1 ? "s" : ""}` : name} onPress={() => onDay(d)} style={{ flex: 1, height: 46, alignItems: "center", justifyContent: "center" }}>
          <View style={{ width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center", backgroundColor: sel ? BRAND : k === today ? c.tint : undefined }}><T bold={sel || k === today} soft={!sel && d.getMonth() !== month.getMonth()} style={[sel && { color: "#fff" }, off && { opacity: 0.35 }]}>{d.getDate()}</T></View>
          <View style={{ height: 5, width: 5, borderRadius: 3, marginTop: 1, backgroundColor: n ? BRAND : "transparent" }} />
        </Pressable>;
      })}</View>)}
    </View>
  );
}
/** État commun : le mois affiché suit le jour choisi. */
export function useMonth(start: () => Date) {
  const [day, setDay] = useState(start), [month, setMonth] = useState(day);
  return { day, month, onMonth: setMonth, onDay: (d: Date) => { setDay(d); setMonth(d); } };
}

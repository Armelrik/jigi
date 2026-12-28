import { useRouter } from "expo-router";
import { RefreshControl, ScrollView, View } from "react-native";
import { addDays, dayKey, monthGrid } from "../../../src/domain/calendar";
import type { MeetingDto } from "../../../src/lib/types";
import { dayLabel } from "@/format";
import { MeetingCard } from "@/meeting";
import { Month, useMonth } from "@/month";
import { Button, Notice, T, useColors } from "@/ui";
import { usePoll } from "@/use-poll";
import { t } from "@/i18n";

export default function Agenda() {
  const c = useColors(), router = useRouter(), m = useMonth(() => new Date()), days = monthGrid(m.month), from = days[0]!, to = addDays(days.at(-1)!, 1);
  // Le jour choisi peut être hors du mois feuilleté : sa liste n'apparaît que s'il est à l'écran.
  const shown = m.day >= from && m.day < to, q = usePoll<MeetingDto[]>(`/calendar?de=${from.toISOString()}&a=${to.toISOString()}`, 30_000);
  const by = new Map<string, MeetingDto[]>(); for (const x of q.data ?? []) { const k = dayKey(new Date(x.startAt)); by.set(k, [...(by.get(k) ?? []), x]); }
  const list = by.get(dayKey(m.day)) ?? [], now = dayKey(new Date());
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 14 }} refreshControl={<RefreshControl refreshing={q.busy} onRefresh={() => void q.refresh()} />}>
      {!!q.error && <Notice>{q.error}</Notice>}
      <Month {...m} count={(k) => by.get(k)?.length ?? 0} />
      <Button title={t("Planifier une réunion")} onPress={() => router.push({ pathname: "/planifier", params: dayKey(m.day) > now ? { jour: dayKey(m.day) } : {} })} />
      <View style={{ flexDirection: "row", alignItems: "center", marginTop: 6 }}><T size={18} bold accessibilityRole="header" style={{ flex: 1 }}>{shown ? dayLabel(m.day.toISOString()).replace(/^./, (x) => x.toUpperCase()) : ""}</T>{(dayKey(m.day) !== now || !shown) && <T bold accessibilityRole="button" onPress={() => m.onDay(new Date())} style={{ color: c.link, paddingVertical: 10 }}>{t("Aujourd'hui")}</T>}</View>
      {shown && list.map((x) => <MeetingCard key={x.id} m={x} onChange={() => void q.load()} />)}
      {shown && q.data && !list.length && <T soft>{t("Rien de prévu ce jour")}</T>}
    </ScrollView>
  );
}

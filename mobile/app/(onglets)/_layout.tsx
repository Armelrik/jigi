import { useEffect } from "react";
import type { ColorValue } from "react-native";
import { Tabs } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import type { ConversationDto, DailyDto } from "../../../src/lib/types";
import { keepRecent } from "@/offline";
import { usePoll } from "@/use-poll";
import { useColors } from "@/ui";
import { t } from "@/i18n";

export default function TabsLayout() {
  const c = useColors(), { data } = usePoll<ConversationDto[]>("/conversations", 20_000, true), { data: dailies } = usePoll<DailyDto[]>("/daily", 60_000, true), unread = (data ?? []).reduce((n, x) => n + x.unread, 0), due = (dailies ?? []).filter((d) => d.today && !d.today.mine).length;
  useEffect(() => { if (data) void keepRecent(data); }, [data]);
  const icon = (name: keyof typeof Ionicons.glyphMap) => function TabIcon({ color, size }: { color: ColorValue; size: number }) { return <Ionicons name={name} color={color as string} size={size} />; };
  return (
    <Tabs screenOptions={{ tabBarActiveTintColor: c.link, tabBarInactiveTintColor: c.soft, tabBarStyle: { backgroundColor: c.surface, borderTopColor: c.line }, headerStyle: { backgroundColor: c.surface }, headerTitleStyle: { color: c.ink }, sceneStyle: { backgroundColor: c.canvas } }}>
      <Tabs.Screen name="index" options={{ title: t("Accueil"), tabBarIcon: icon("home-outline") }} />
      <Tabs.Screen name="messages" options={{ title: t("Messages"), tabBarIcon: icon("chatbubble-outline"), tabBarBadge: unread || undefined }} />
      <Tabs.Screen name="agenda" options={{ title: t("Agenda"), tabBarIcon: icon("calendar-outline") }} />
      <Tabs.Screen name="daily" options={{ title: t("Daily"), tabBarIcon: icon("checkbox-outline"), tabBarBadge: due || undefined }} />
      <Tabs.Screen name="contacts" options={{ title: t("Contacts"), tabBarIcon: icon("people-outline") }} />
    </Tabs>
  );
}

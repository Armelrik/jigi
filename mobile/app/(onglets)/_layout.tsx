import type { ColorValue } from "react-native";
import { Tabs } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import type { ConversationDto } from "../../../src/lib/types";
import { usePoll } from "@/use-poll";
import { BRAND, useColors } from "@/ui";

export default function TabsLayout() {
  const c = useColors(), { data } = usePoll<ConversationDto[]>("/conversations", 20_000), unread = (data ?? []).reduce((n, x) => n + x.unread, 0);
  const icon = (name: keyof typeof Ionicons.glyphMap) => function TabIcon({ color, size }: { color: ColorValue; size: number }) { return <Ionicons name={name} color={color as string} size={size} />; };
  return (
    <Tabs screenOptions={{ tabBarActiveTintColor: BRAND, tabBarStyle: { backgroundColor: c.surface, borderTopColor: c.line }, headerStyle: { backgroundColor: c.surface }, headerTitleStyle: { color: c.ink }, sceneStyle: { backgroundColor: c.canvas } }}>
      <Tabs.Screen name="index" options={{ title: "Accueil", tabBarIcon: icon("home-outline") }} />
      <Tabs.Screen name="messages" options={{ title: "Messages", tabBarIcon: icon("chatbubble-outline"), tabBarBadge: unread || undefined }} />
      <Tabs.Screen name="contacts" options={{ title: "Contacts", tabBarIcon: icon("people-outline") }} />
    </Tabs>
  );
}

import { Ionicons } from "@expo/vector-icons";
import type { ReactNode } from "react";
import { Modal, Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { RED, T, useColors } from "@/ui";
import { t } from "@/i18n";

/** Panneau posé en bas de l'écran ; toucher au-dessus le ferme. */
export function Sheet({ title, open, onClose, children }: { title?: string; open: boolean; onClose: () => void; children: ReactNode }) {
  const c = useColors(), inset = useSafeAreaInsets();
  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={onClose}><View style={{ flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(6,10,22,0.55)" }}>
      <Pressable accessibilityRole="button" accessibilityLabel={t("Fermer")} onPress={onClose} style={{ flex: 1 }} />
      <View accessibilityViewIsModal style={{ maxHeight: "75%", backgroundColor: c.surface, borderTopLeftRadius: 18, borderTopRightRadius: 18, paddingTop: 16 }}>
        {!!title && <T bold size={17} accessibilityRole="header" style={{ paddingHorizontal: 20, paddingBottom: 8 }}>{title}</T>}
        <ScrollView contentContainerStyle={{ paddingBottom: Math.max(20, inset.bottom + 8) }}>{children}</ScrollView>
      </View></View></Modal>
  );
}
export function SheetRow({ icon, label, onPress, danger }: { icon: keyof typeof Ionicons.glyphMap; label: string; onPress: () => void; danger?: boolean }) {
  const c = useColors(), color = danger ? RED : c.ink;
  return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 14, minHeight: 52, paddingHorizontal: 20, backgroundColor: pressed ? c.muted : undefined })}><Ionicons name={icon} size={22} color={danger ? RED : c.link} /><T size={16} style={{ color, flex: 1 }}>{label}</T></Pressable>;
}

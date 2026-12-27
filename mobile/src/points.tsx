import { Pressable, View } from "react-native";
import { clock } from "../../src/domain/minutes";
import { T, useColors } from "@/ui";
import { t } from "@/i18n";

export const PARTS = [["summary", "Résumé"], ["decisions", "Décisions"], ["questions", "Questions ouvertes"], ["actions", "Actions"]] as const;
/** Horaire à toucher pour écouter le passage. Sans `go`, le son n'existe plus : simple texte. */
export function At({ ms, go }: { ms: number | null; go?: (ms: number) => void }) {
  const c = useColors(); if (ms === null || !go) return <View />;
  return <Pressable accessibilityRole="button" accessibilityLabel={t`Écouter à ${clock(ms)}`} hitSlop={8} onPress={() => go(ms)} style={{ alignSelf: "flex-start", backgroundColor: c.tint, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4 }}><T size={13} bold style={{ color: c.link }}>{clock(ms)}</T></Pressable>;
}

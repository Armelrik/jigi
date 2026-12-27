import { Ionicons } from "@expo/vector-icons";
import { useContext, useState } from "react";
import { Image, Pressable, StyleSheet, Text, View, useColorScheme, type PressableProps, type TextProps } from "react-native";
import { imageSource } from "@/api";
import { Photos } from "@/photos";

const LIGHT = { canvas: "#F3F7FF", surface: "#FFFFFF", muted: "#F2F5FB", line: "#E3E9F4", ink: "#0B1020", soft: "#5D6882", link: "#1F56E0", tint: "#E4EDFF" };
const DARK: typeof LIGHT = { canvas: "#0B1020", surface: "#121A30", muted: "#1A2440", line: "#26324F", ink: "#EEF2FB", soft: "#9AA6C2", link: "#8FB0FF", tint: "#1B2F63" };
export const BRAND = "#2D6BFF", NAVY = "#0B1020", GREEN = "#00C781", RED = "#DC2626";
export const useColors = () => (useColorScheme() === "dark" ? DARK : LIGHT);

export function T({ size = 15, bold, soft, style, ...p }: TextProps & { size?: number; bold?: boolean; soft?: boolean }) {
  const c = useColors(); return <Text style={[{ color: soft ? c.soft : c.ink, fontSize: size, fontWeight: bold ? "700" : "400" }, style]} {...p} />;
}
export function Button({ title, tone = "primary", disabled, ...p }: PressableProps & { title: string; tone?: "primary" | "soft"; disabled?: boolean }) {
  const c = useColors(), main = tone === "primary";
  return <Pressable accessibilityRole="button" disabled={disabled} {...p} style={({ pressed }) => [s.btn, { backgroundColor: main ? BRAND : c.tint, opacity: disabled ? 0.5 : pressed ? 0.8 : 1 }]}><Text style={{ color: main ? "#fff" : c.link, fontWeight: "700", fontSize: 16 }}>{title}</Text></Pressable>;
}
const COLORS = ["#1F56E0", "#B45309", "#4D7C0F", "#7E22CE", "#BE123C", "#0E7490"];
export function Avatar({ name, id, size = 44, online }: { name: string; id?: string; size?: number; online?: boolean }) {
  const photo = useContext(Photos).get(id ?? ""), [failed, setFailed] = useState("");
  const w = name.trim().split(/\s+/), txt = ((w[0]?.[0] ?? "?") + (w.length > 1 ? w[w.length - 1]![0] : "")).toUpperCase(), h = [...name].reduce((n, x) => (n * 31 + x.charCodeAt(0)) >>> 0, 0);
  return <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: COLORS[h % COLORS.length], alignItems: "center", justifyContent: "center" }}><Text style={{ color: "#fff", fontWeight: "700", fontSize: size * 0.36 }}>{txt}</Text>{photo && photo !== failed && <Image source={imageSource(photo)} onError={() => setFailed(photo)} accessibilityIgnoresInvertColors style={{ position: "absolute", width: size, height: size, borderRadius: size / 2 }} />}{online && <View style={[s.dot, { width: size * 0.3, height: size * 0.3, borderRadius: size }]} />}</View>;
}
export function GroupIcon({ size = 44 }: { size?: number }) { const c = useColors(); return <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: c.tint, alignItems: "center", justifyContent: "center" }}><Ionicons name="people" size={size * 0.5} color={c.link} /></View>; }
export function Notice({ children }: { children: React.ReactNode }) { return children ? <View accessibilityRole="alert" style={s.notice}><Text style={{ color: "#7C2D12" }}>{children}</Text></View> : null; }
const s = StyleSheet.create({
  btn: { minHeight: 50, borderRadius: 12, alignItems: "center", justifyContent: "center", paddingHorizontal: 18 },
  dot: { position: "absolute", right: -1, bottom: -1, backgroundColor: GREEN, borderWidth: 2, borderColor: "#fff" },
  notice: { backgroundColor: "#FFEDD5", borderRadius: 10, padding: 12, margin: 12 },
});

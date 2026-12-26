import type { Metadata } from "next";
import { SettingsScreen } from "@/components/settings";
export const metadata: Metadata = { title: "Paramètres" };
export default function Page() { return <SettingsScreen />; }

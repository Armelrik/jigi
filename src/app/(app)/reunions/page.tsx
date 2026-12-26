import type { Metadata } from "next";
import { MeetingsScreen } from "@/components/meetings";
export const metadata: Metadata = { title: "Réunions" };
export default function Page() { return <MeetingsScreen />; }

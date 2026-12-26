import type { Metadata } from "next";
import { DailyScreen } from "@/components/daily";
export const metadata: Metadata = { title: "Daily" };
export default async function Page({ searchParams }: { searchParams: Promise<{ id?: string }> }) { return <DailyScreen initial={(await searchParams).id} />; }

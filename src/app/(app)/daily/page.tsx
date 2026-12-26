import { pageTitle } from "@/server/i18n";
import { DailyScreen } from "@/components/daily";
export const generateMetadata = pageTitle("Daily");
export default async function Page({ searchParams }: { searchParams: Promise<{ id?: string }> }) { return <DailyScreen initial={(await searchParams).id} />; }

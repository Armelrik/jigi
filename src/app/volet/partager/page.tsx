import { VoletShare } from "@/components/volet";
export default async function Page({ searchParams }: { searchParams: Promise<{ texte?: string }> }) { return <VoletShare text={(await searchParams).texte?.slice(0, 600) ?? ""} />; }

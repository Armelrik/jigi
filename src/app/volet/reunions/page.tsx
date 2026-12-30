import { VoletMeetings } from "@/components/volet";
export default async function Page({ searchParams }: { searchParams: Promise<{ titre?: string }> }) { return <VoletMeetings title={(await searchParams).titre?.slice(0, 120)} />; }

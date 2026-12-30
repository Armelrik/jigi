import { Conversation } from "@/components/messages/conversation";
export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ texte?: string }> }) { const { id } = await params, { texte } = await searchParams; return <Conversation key={id} id={id} draft={texte?.slice(0, 600)} />; }

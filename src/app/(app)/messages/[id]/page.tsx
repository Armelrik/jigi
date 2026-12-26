import type { Metadata } from "next";
import { Conversation } from "@/components/messages/conversation";
export const metadata: Metadata = { title: "Messages" };
export default async function Page({ params }: { params: Promise<{ id: string }> }) { const { id } = await params; return <Conversation key={id} id={id} />; }

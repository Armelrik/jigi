import { pageTitle } from "@/server/i18n";
import { Conversation } from "@/components/messages/conversation";
export const generateMetadata = pageTitle("Messages");
export default async function Page({ params }: { params: Promise<{ id: string }> }) { const { id } = await params; return <Conversation key={id} id={id} />; }

import { pageTitle } from "@/server/i18n";
import { TeamScreen } from "@/components/teams";
export const generateMetadata = pageTitle("Équipe");
export default async function Page({ params }: { params: Promise<{ id: string }> }) { return <TeamScreen id={(await params).id} />; }

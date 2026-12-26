import { pageTitle } from "@/server/i18n";
import { TeamsScreen } from "@/components/teams";
export const generateMetadata = pageTitle("Équipes");
export default function Page() { return <TeamsScreen />; }

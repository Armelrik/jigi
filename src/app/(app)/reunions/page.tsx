import { pageTitle } from "@/server/i18n";
import { MeetingsScreen } from "@/components/meetings";
export const generateMetadata = pageTitle("Réunions");
export default function Page() { return <MeetingsScreen />; }

import { pageTitle } from "@/server/i18n";
import { AgendaScreen } from "@/components/agenda";
export const generateMetadata = pageTitle("Agenda");
export default function Page() { return <AgendaScreen />; }

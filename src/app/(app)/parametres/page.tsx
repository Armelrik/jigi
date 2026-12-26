import { pageTitle } from "@/server/i18n";
import { SettingsScreen } from "@/components/settings";
export const generateMetadata = pageTitle("Paramètres");
export default function Page() { return <SettingsScreen />; }

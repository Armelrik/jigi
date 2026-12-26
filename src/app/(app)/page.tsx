import { pageTitle } from "@/server/i18n";
import { HomeScreen } from "@/components/meetings";
export const generateMetadata = pageTitle("Accueil");
export default function Page() { return <HomeScreen />; }

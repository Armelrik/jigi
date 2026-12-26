import { pageTitle } from "@/server/i18n";
import { DocumentsScreen } from "@/components/documents";
export const generateMetadata = pageTitle("Documents");
export default function Page() { return <DocumentsScreen />; }

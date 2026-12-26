import { pageTitle } from "@/server/i18n";
import { ContactsScreen } from "@/components/contacts";
export const generateMetadata = pageTitle("Contacts");
export default function Page() { return <ContactsScreen />; }

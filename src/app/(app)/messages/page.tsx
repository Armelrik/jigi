import { MessageCircle } from "lucide-react";
import { i18n, pageTitle } from "@/server/i18n";
export const generateMetadata = pageTitle("Messages");
export default async function Page() {
  const { t } = await i18n(); return <div className="grid flex-1 place-items-center bg-surface p-8 text-center text-sm text-ink-muted"><div><MessageCircle className="mx-auto mb-3 h-8 w-8" />{t("Choisissez une conversation, ou créez-en une.")}</div></div>; }

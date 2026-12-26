import { AuthForm } from "@/components/auth/form";
import { i18n } from "@/server/i18n";
// Un clic est demandé : les antivirus de messagerie ouvrent les liens et les consommeraient.
export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { t } = await i18n();
  return (<><h1 className="mb-2 font-display text-2xl font-bold">{t("Confirmer votre adresse")}</h1><p className="mb-6 text-sm text-ink-muted">{t("Un dernier clic pour activer l'envoi d'invitations.")}</p>
    <AuthForm action="/auth/verify" next="/" extra={{ token: (await params).token }} submit={t("Confirmer mon adresse")} fields={[]} /></>);
}

import { smsEnabled } from "@/server/sms";
import Link from "next/link";
import { ForgotForm } from "@/components/auth/forgot";
import { i18n, pageTitle } from "@/server/i18n";
export const generateMetadata = pageTitle("Mot de passe oublié");
export default async function Page() {
  const { t } = await i18n();
  return (<>
    <h1 className="font-display text-2xl font-bold">{t("Mot de passe oublié")}</h1><p className="mb-6 mt-1 text-sm text-ink-muted">{smsEnabled() ? t("Par e-mail, vous recevez un lien. Avec un numéro de téléphone, un code par SMS.") : t("Vous recevrez un lien par e-mail. Si vous vous connectez avec un numéro, demandez un lien à l'administrateur de votre espace.")}</p>
    <ForgotForm />
    <Link className="mt-6 inline-block text-sm text-link hover:underline" href="/connexion">{t("Retour à la connexion")}</Link>
  </>);
}

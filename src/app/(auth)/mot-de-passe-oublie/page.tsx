import Link from "next/link";
import { AuthForm } from "@/components/auth/form";
import { i18n, pageTitle } from "@/server/i18n";
export const generateMetadata = pageTitle("Mot de passe oublié");
export default async function Page() {
  const { t } = await i18n();
  return (<>
    <h1 className="font-display text-2xl font-bold">{t("Mot de passe oublié")}</h1><p className="mb-6 mt-1 text-sm text-ink-muted">{t("Nous vous enverrons un lien valable une heure.")}</p>
    <AuthForm action="/auth/forgot" submit={t("Recevoir le lien")} done={t("Si un compte existe avec cette adresse, un e-mail vient de partir.")} fields={[{ name: "email", label: t("Adresse e-mail"), type: "email", autoComplete: "email" }]} />
    <Link className="mt-6 inline-block text-sm text-link hover:underline" href="/connexion">{t("Retour à la connexion")}</Link>
  </>);
}

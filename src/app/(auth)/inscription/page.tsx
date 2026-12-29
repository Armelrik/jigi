import Link from "next/link";
import { AuthForm } from "@/components/auth/form";
import { smsEnabled } from "@/server/sms";
import { i18n, pageTitle } from "@/server/i18n";
export const generateMetadata = pageTitle("Créer un espace");
export default async function Page() {
  const { t } = await i18n();
  return (<>
    <h1 className="font-display text-2xl font-bold">{t("Créer l'espace de votre entreprise")}</h1>
    <p className="mb-6 mt-1 text-sm text-ink-muted">{t("Gratuit jusqu'à 5 membres. Vous inviterez votre équipe ensuite.")}</p>
    <AuthForm action="/auth/signup" next="/" submit={t("Créer mon espace")} fields={[{ name: "organization", label: t("Nom de l'entreprise"), autoComplete: "organization" }, { name: "name", label: t("Votre nom"), autoComplete: "name" }, smsEnabled() ? { name: "login", label: t("Adresse e-mail ou numéro de téléphone"), type: "contact", autoComplete: "username" } : { name: "email", label: t("Adresse e-mail professionnelle"), type: "email", autoComplete: "email" }, { name: "password", label: t("Mot de passe"), type: "password", autoComplete: "new-password", hint: t("12 caractères au moins, avec majuscule, minuscule et chiffre.") }]} />
    <p className="mt-6 text-sm">{t("Déjà un compte ?")}{" "}<Link className="font-semibold text-link hover:underline" href="/connexion">{t("Se connecter")}</Link></p>
  </>);
}

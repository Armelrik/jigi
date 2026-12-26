import { AuthForm } from "@/components/auth/form";
import { i18n } from "@/server/i18n";
export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { t } = await i18n();
  return (<><h1 className="mb-6 font-display text-2xl font-bold">{t("Nouveau mot de passe")}</h1>
    <AuthForm action="/auth/reset" next="/connexion" extra={{ token: (await params).token }} submit={t("Enregistrer")} fields={[{ name: "password", label: t("Nouveau mot de passe"), type: "password", autoComplete: "new-password", hint: t("12 caractères au moins, avec majuscule, minuscule et chiffre.") }]} /></>);
}

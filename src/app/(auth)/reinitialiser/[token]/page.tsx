import { AuthForm } from "@/components/auth/form";
export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  return (<><h1 className="mb-6 font-display text-2xl font-bold">Nouveau mot de passe</h1>
    <AuthForm action="/auth/reset" next="/connexion" extra={{ token: (await params).token }} submit="Enregistrer" fields={[{ name: "password", label: "Nouveau mot de passe", type: "password", autoComplete: "new-password", hint: "12 caractères au moins, avec majuscule, minuscule et chiffre." }]} /></>);
}

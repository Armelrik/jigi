import type { Metadata } from "next";
import Link from "next/link";
import { AuthForm } from "@/components/auth/form";
export const metadata: Metadata = { title: "Créer un espace" };
export default function Page() {
  return (<>
    <h1 className="font-display text-2xl font-bold">Créer l&apos;espace de votre entreprise</h1>
    <p className="mb-6 mt-1 text-sm text-ink-muted">Gratuit jusqu&apos;à 5 membres. Vous inviterez votre équipe ensuite.</p>
    <AuthForm action="/auth/signup" next="/" submit="Créer mon espace" fields={[{ name: "organization", label: "Nom de l'entreprise", autoComplete: "organization" }, { name: "name", label: "Votre nom", autoComplete: "name" }, { name: "email", label: "Adresse e-mail professionnelle", type: "email", autoComplete: "email" }, { name: "password", label: "Mot de passe", type: "password", autoComplete: "new-password", hint: "12 caractères au moins, avec majuscule, minuscule et chiffre." }]} />
    <p className="mt-6 text-sm">Déjà un compte ? <Link className="font-semibold text-link hover:underline" href="/connexion">Se connecter</Link></p>
  </>);
}

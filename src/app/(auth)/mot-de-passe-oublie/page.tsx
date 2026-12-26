import type { Metadata } from "next";
import Link from "next/link";
import { AuthForm } from "@/components/auth/form";
export const metadata: Metadata = { title: "Mot de passe oublié" };
export default function Page() {
  return (<>
    <h1 className="font-display text-2xl font-bold">Mot de passe oublié</h1><p className="mb-6 mt-1 text-sm text-ink-muted">Nous vous enverrons un lien valable une heure.</p>
    <AuthForm action="/auth/forgot" submit="Recevoir le lien" done="Si un compte existe avec cette adresse, un e-mail vient de partir." fields={[{ name: "email", label: "Adresse e-mail", type: "email", autoComplete: "email" }]} />
    <Link className="mt-6 inline-block text-sm text-link hover:underline" href="/connexion">Retour à la connexion</Link>
  </>);
}

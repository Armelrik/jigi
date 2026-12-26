import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthForm } from "@/components/auth/form";
import { kudiConfig } from "@/server/env";
import { currentSession } from "@/server/session";
export const metadata: Metadata = { title: "Connexion" };
const KUDI: Record<string, string> = {
  expire: "L'ouverture depuis Kudi a expiré. Réessayez.", indisponible: "La liaison avec Kudi n'est pas configurée.", revoked: "Votre accès à cet espace Jigi a été retiré. Contactez votre administrateur.",
  login: "Un compte Jigi existe déjà avec votre adresse. Connectez-vous une fois ici pour le relier à Kudi.", not_activated: "Jigi n'est pas encore activé pour votre entreprise. Demandez à votre administrateur Kudi de l'ouvrir une première fois.", limit: "Votre espace Jigi a atteint sa limite de membres.",
};
export default async function Page({ searchParams }: { searchParams: Promise<{ kudi?: string; suite?: string }> }) {
  const q = await searchParams;
  // Retour interne uniquement.
  const next = q.kudi === "login" ? "/kudi/demarrer" : q.suite && /^\/(?!\/)[\w\-/]*$/.test(q.suite) ? q.suite : "/";
  if (!q.kudi && (await currentSession())) redirect(next);
  return (<>
    <h1 className="font-display text-2xl font-bold">Connexion</h1>
    <p className="mb-6 mt-1 text-sm text-ink-muted">Retrouvez votre équipe.</p>
    {q.kudi && KUDI[q.kudi] && <p role="status" className="mb-4 rounded-lg bg-amber-500/15 px-3 py-2 text-sm">{KUDI[q.kudi]}</p>}
    <AuthForm action="/auth/login" next={next} submit="Se connecter" fields={[{ name: "email", label: "Adresse e-mail", type: "email", autoComplete: "email" }, { name: "password", label: "Mot de passe", type: "password", autoComplete: "current-password" }]} />
    {kudiConfig() && <a href="/kudi/demarrer" className="btn-soft mt-3 w-full">Continuer avec Kudi</a>}
    <div className="mt-6 flex justify-between text-sm"><Link className="text-link hover:underline" href="/mot-de-passe-oublie">Mot de passe oublié</Link><Link className="font-semibold text-link hover:underline" href="/inscription">Créer un espace</Link></div>
  </>);
}

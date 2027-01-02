import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthForm } from "@/components/auth/form";
import { kudiConfig } from "@/server/env";
import { currentSession } from "@/server/session";
import { i18n, pageTitle } from "@/server/i18n";
export const generateMetadata = pageTitle("Connexion");
const KUDI: Record<string, string> = {
  expire: "L'ouverture depuis Kudi a expiré. Réessayez.", indisponible: "La liaison avec Kudi n'est pas configurée.", revoked: "Votre accès à cet espace Jigi a été retiré. Contactez votre administrateur.",
  login: "Un compte Jigi existe déjà avec votre adresse. Connectez-vous une fois ici pour le relier à Kudi.", not_activated: "Jigi n'est pas encore activé pour votre entreprise. Demandez à votre administrateur Kudi de l'ouvrir une première fois.", limit: "Votre espace Jigi a atteint sa limite de membres.",
};
export default async function Page({ searchParams }: { searchParams: Promise<{ kudi?: string; suite?: string }> }) {
  const { t } = await i18n();
  const q = await searchParams;
  // Retour interne uniquement.
  const next = q.kudi === "login" ? "/kudi/demarrer?suite=1" : q.suite && /^\/(?!\/)[\w\-/]*$|^\/ouvrir\?espace=[0-9a-f-]{36}&vers=[\w\-%]+$/.test(q.suite) ? q.suite : "/";
  if (!q.kudi && (await currentSession())) redirect(next);
  return (<>
    <h1 className="font-display text-2xl font-bold">{t("Connexion")}</h1>
    <p className="mb-6 mt-1 text-sm text-ink-muted">{t("Retrouvez votre équipe.")}</p>
    {q.kudi && KUDI[q.kudi] && <p role="status" className="mb-4 rounded-lg bg-amber-500/15 px-3 py-2 text-sm">{t(KUDI[q.kudi]!)}</p>}
    <AuthForm action="/auth/login" next={next} submit={t("Se connecter")} fields={[{ name: "login", label: t("Adresse e-mail ou numéro de téléphone"), type: "contact", autoComplete: "username" }, { name: "password", label: t("Mot de passe"), type: "password", autoComplete: "current-password" }]} />
    {kudiConfig() && <a href="/kudi/demarrer?choisir=web" className="btn-soft mt-3 w-full">{t("Continuer avec Kudi")}</a>}
    <div className="mt-6 flex justify-between text-sm"><Link className="text-link hover:underline" href="/mot-de-passe-oublie">{t("Mot de passe oublié")}</Link><Link className="font-semibold text-link hover:underline" href="/inscription">{t("Créer un espace")}</Link></div>
  </>);
}

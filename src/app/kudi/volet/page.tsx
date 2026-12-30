import { MessagesSquare } from "lucide-react";
import { i18n } from "@/server/i18n";
const WHY: Record<string, string> = {
  activer: "Jigi n'est pas encore ouvert pour votre entreprise. Vous pouvez l'activer, ou relier un espace Jigi que vous avez déjà.", not_activated: "Jigi n'est pas encore activé pour votre entreprise. Demandez à votre administrateur Kudi de l'ouvrir une première fois.",
  login: "Un compte Jigi existe déjà avec votre adresse. Connectez-vous une fois dans Jigi pour le relier, puis revenez ici.", revoked: "Votre accès à cet espace Jigi a été retiré. Contactez votre administrateur.", limit: "Votre espace Jigi a atteint sa limite de membres.",
};
/** Volet qui ne peut pas s'ouvrir : l'explication, et la suite dans un nouvel onglet. */
export default async function Page({ searchParams }: { searchParams: Promise<{ raison?: string }> }) {
  const { t } = await i18n(), why = (await searchParams).raison ?? "", go = why === "activer" ? "Activer Jigi" : why === "login" ? "Se connecter à Jigi" : why in WHY ? null : "Ouvrir Jigi";
  return <main className="grid min-h-dvh place-items-center bg-surface p-6 text-center"><div className="max-w-xs"><MessagesSquare className="mx-auto h-9 w-9 text-link" /><p className="mt-4 text-sm">{t(WHY[why] ?? "Jigi n'a pas pu s'ouvrir ici. Fermez le volet puis rouvrez-le.")}</p>{go && <a className="btn-primary mt-5" href={why === "login" ? "/connexion?kudi=login" : "/kudi/demarrer"} target="_blank" rel="noopener">{t(go)}</a>}</div></main>;
}

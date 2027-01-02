import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { Logo } from "@/components/logo";
import { APP_COOKIE, appCode, isChallenge } from "@/server/app-login";
import { kudiConfig } from "@/server/env";
import { i18n } from "@/server/i18n";
import { currentSession } from "@/server/session";
/** Retour vers l'application : la personne voit sous quel compte et dans quelle société elle entre, puis touche le bouton. */
export default async function Page() {
  const { t } = await i18n(), s = await currentSession(), challenge = (await cookies()).get(APP_COOKIE)?.value;
  if (!s || !kudiConfig() || !isChallenge(challenge)) redirect("/connexion?kudi=expire");
  return <main className="grid min-h-dvh place-items-center p-5"><div className="card w-full max-w-md p-7"><Logo />
    <h1 className="mt-6 font-display text-2xl font-bold">{s.tenantName}</h1>
    <p className="mb-5 mt-2 text-sm text-ink-muted">{t`Vous entrez dans l'application Jigi en tant que ${s.name}.`}</p>
    <a className="btn-primary w-full" href={`jigi://kudi?code=${encodeURIComponent(appCode(s.userId, s.tenantId, challenge))}`}>{t("Continuer dans l'application")}</a>
    <a className="btn-soft mt-3 w-full" href="/kudi/demarrer?choisir=1">{t("Choisir une autre société")}</a>
    <p className="mt-4 text-xs text-ink-muted">{t("Si vous n'avez pas demandé à ouvrir l'application, fermez cette page.")}</p>
  </div></main>;
}

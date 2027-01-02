import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { ActivateForm } from "@/components/auth/activate";
import { Logo } from "@/components/logo";
import { APP_COOKIE, isChallenge } from "@/server/app-login";
import { PENDING_COOKIE, linkable, readPass } from "@/server/kudi";
import { currentSession } from "@/server/session";
import { i18n } from "@/server/i18n";
export default async function Page() {
  const { t } = await i18n();
  const p = readPass((await cookies()).get(PENDING_COOKIE)?.value ?? "");
  if (!p) redirect("/connexion?kudi=expire");
  const s = await currentSession(), mine = s ? await linkable(s.userId) : [];
  return (
    <main className="grid min-h-dvh place-items-center p-5"><div className="card w-full max-w-md p-7"><Logo />
      <h1 className="mt-6 font-display text-2xl font-bold">{t("Ouvrir Jigi pour")}{" "}{p.tenant.name}</h1>
      <p className="mb-5 mt-2 text-sm text-ink-muted">{t("Vos collègues entreront dans Jigi avec leur compte Kudi. Jigi ne reçoit que le nom et l'adresse des personnes, jamais vos données comptables.")}</p>
      <ActivateForm spaces={mine} company={p.tenant.name} next={isChallenge((await cookies()).get(APP_COOKIE)?.value) ? "/kudi/application" : "/"} />
      {!s && <p className="mt-5 border-t border-line pt-4 text-sm text-ink-muted">{t("Vous avez déjà un espace Jigi ?")}{" "}<Link className="font-semibold text-link hover:underline" href="/connexion?suite=/kudi/activer">{t("Connectez-vous pour le relier")}</Link></p>}
    </div></main>
  );
}

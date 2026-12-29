import type { Metadata } from "next";
import Link from "next/link";
import { cache } from "react";
import { AuthForm } from "@/components/auth/form";
import { OrgLogo } from "@/components/ui";
import { withLookup, withTenant } from "@/server/db";
import { appUrl } from "@/server/env";
import { i18n } from "@/server/i18n";
import { formatPhone } from "@/domain/phone";
import { logoInline } from "@/server/pictures";
import { currentSession } from "@/server/session";

type Props = { params: Promise<{ token: string }> };
const find = cache(async (token: string) => {
  const l = await withLookup(token, (tx) => tx.joinLink.findFirst({ where: { token } }));
  return !l || l.expiresAt < new Date() ? null : withTenant(l.tenantId, async (tx) => ({ name: (await tx.organization.findUniqueOrThrow({ where: { id: l.tenantId } })).name, logo: await logoInline(tx) }));
});
/** Titre et image de l'aperçu affiché par WhatsApp. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { t } = await i18n(), org = await find((await params).token), title = org ? t`Rejoindre ${org.name} sur Jigi` : t("Invitation expirée"), description = t("Messages, appels et réunions de toute l'équipe, au même endroit.");
  return { title, description, openGraph: { title, description, siteName: "Jigi", images: [{ url: `${appUrl()}/icon-512.png`, width: 512, height: 512 }] } };
}
export default async function Page({ params }: Props) {
  const { t } = await i18n(), { token } = await params, [org, s] = await Promise.all([find(token), currentSession()]);
  if (!org) return (<><h1 className="font-display text-2xl font-bold">{t("Invitation expirée")}</h1><p className="mt-2 text-sm text-ink-muted">{t("Ce lien a déjà servi ou n'est plus valable. Demandez une nouvelle invitation.")}</p><Link href="/connexion" className="btn-soft mt-6">{t("Aller à la connexion")}</Link></>);
  return (<>
    {org.logo && <OrgLogo src={org.logo} className="mb-4 h-16 max-w-40 border border-line p-1.5" />}<h1 className="font-display text-2xl font-bold">{t("Rejoindre")}{" "}{org.name}</h1>
    <p className="mb-6 mt-1 text-sm text-ink-muted">{s ? t`Vous êtes connecté avec ${s.email ?? formatPhone(s.phone!)}.` : t("Créez votre compte pour retrouver votre équipe.")}</p>
    <AuthForm action="/invitations/join" next="/" extra={{ token }} submit={s ? t("Rejoindre l'espace") : t("Créer mon compte et rejoindre")} fields={s ? [] : [{ name: "name", label: t("Votre nom"), autoComplete: "name" }, { name: "login", label: t("Adresse e-mail ou numéro de téléphone"), type: "contact", autoComplete: "username" }, { name: "password", label: t("Mot de passe"), type: "password", autoComplete: "new-password", hint: t("12 caractères au moins, avec majuscule, minuscule et chiffre.") }]} />
    {!s && <p className="mt-6 text-sm">{t("Vous avez déjà un compte ?")}{" "}<Link className="font-semibold text-link hover:underline" href={`/connexion?suite=/rejoindre/${token}`}>{t("Se connecter")}</Link></p>}
  </>);
}

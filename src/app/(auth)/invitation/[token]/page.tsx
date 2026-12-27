import Link from "next/link";
import { AuthForm } from "@/components/auth/form";
import { sha256 } from "@/server/crypto";
import { db, withLookup, withTenant } from "@/server/db";
import { currentSession } from "@/server/session";
import { logoInline } from "@/server/pictures";
import { OrgLogo } from "@/components/ui";
import { i18n, pageTitle } from "@/server/i18n";
export const generateMetadata = pageTitle("Invitation");
export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { t } = await i18n();
  const { token } = await params;
  const inv = await withLookup(sha256(token), (tx) => tx.invitation.findFirst({ where: { tokenHash: sha256(token) } }));
  if (!inv || inv.acceptedAt || inv.expiresAt < new Date()) return (<><h1 className="font-display text-2xl font-bold">{t("Invitation expirée")}</h1><p className="mt-2 text-sm text-ink-muted">{t("Ce lien a déjà servi ou n'est plus valable. Demandez une nouvelle invitation.")}</p><Link href="/connexion" className="btn-soft mt-6">{t("Aller à la connexion")}</Link></>);
  const [org, user, s, logo] = await Promise.all([withTenant(inv.tenantId, (tx) => tx.organization.findUniqueOrThrow({ where: { id: inv.tenantId } })), db().user.findUnique({ where: { email: inv.email } }), currentSession(), withTenant(inv.tenantId, logoInline)]);
  const ready = !user || s?.userId === user.id;
  return (<>
    {logo && <OrgLogo src={logo} className="mb-4 h-16 max-w-40 border border-line p-1.5" />}<h1 className="font-display text-2xl font-bold">{t("Rejoindre")}{" "}{org.name}</h1><p className="mb-6 mt-1 text-sm text-ink-muted">{t("Invitation pour")}{" "}{inv.email}</p>
    {ready ? <AuthForm action="/invitations/accept" next="/" extra={{ token }} submit={user ? t("Rejoindre l'espace") : t("Créer mon compte et rejoindre")} fields={user ? [] : [{ name: "name", label: t("Votre nom"), autoComplete: "name" }, { name: "password", label: t("Mot de passe"), type: "password", autoComplete: "new-password", hint: t("12 caractères au moins, avec majuscule, minuscule et chiffre.") }]} />
      : <><p className="mb-4 text-sm">{t("Un compte existe déjà avec cette adresse. Connectez-vous pour accepter.")}</p><Link className="btn-primary w-full" href={`/connexion?suite=/invitation/${token}`}>{t("Se connecter")}</Link></>}
  </>);
}

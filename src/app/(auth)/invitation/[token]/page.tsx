import type { Metadata } from "next";
import Link from "next/link";
import { AuthForm } from "@/components/auth/form";
import { sha256 } from "@/server/crypto";
import { db, withLookup, withTenant } from "@/server/db";
import { currentSession } from "@/server/session";
export const metadata: Metadata = { title: "Invitation" };
export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const inv = await withLookup(sha256(token), (tx) => tx.invitation.findFirst({ where: { tokenHash: sha256(token) } }));
  if (!inv || inv.acceptedAt || inv.expiresAt < new Date()) return (<><h1 className="font-display text-2xl font-bold">Invitation expirée</h1><p className="mt-2 text-sm text-ink-muted">Ce lien a déjà servi ou n&apos;est plus valable. Demandez une nouvelle invitation.</p><Link href="/connexion" className="btn-soft mt-6">Aller à la connexion</Link></>);
  const [org, user, s] = await Promise.all([withTenant(inv.tenantId, (tx) => tx.organization.findUniqueOrThrow({ where: { id: inv.tenantId } })), db().user.findUnique({ where: { email: inv.email } }), currentSession()]);
  const ready = !user || s?.userId === user.id;
  return (<>
    <h1 className="font-display text-2xl font-bold">Rejoindre {org.name}</h1><p className="mb-6 mt-1 text-sm text-ink-muted">Invitation pour {inv.email}</p>
    {ready ? <AuthForm action="/invitations/accept" next="/" extra={{ token }} submit={user ? "Rejoindre l'espace" : "Créer mon compte et rejoindre"} fields={user ? [] : [{ name: "name", label: "Votre nom", autoComplete: "name" }, { name: "password", label: "Mot de passe", type: "password", autoComplete: "new-password", hint: "12 caractères au moins, avec majuscule, minuscule et chiffre." }]} />
      : <><p className="mb-4 text-sm">Un compte existe déjà avec cette adresse. Connectez-vous pour accepter.</p><Link className="btn-primary w-full" href={`/connexion?suite=/invitation/${token}`}>Se connecter</Link></>}
  </>);
}

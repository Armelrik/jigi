import { AuthForm } from "@/components/auth/form";
// Un clic est demandé : les antivirus de messagerie ouvrent les liens et les consommeraient.
export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  return (<><h1 className="mb-2 font-display text-2xl font-bold">Confirmer votre adresse</h1><p className="mb-6 text-sm text-ink-muted">Un dernier clic pour activer l&apos;envoi d&apos;invitations.</p>
    <AuthForm action="/auth/verify" next="/" extra={{ token: (await params).token }} submit="Confirmer mon adresse" fields={[]} /></>);
}

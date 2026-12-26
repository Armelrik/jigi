import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { AuthForm } from "@/components/auth/form";
import { Logo } from "@/components/logo";
import { PENDING_COOKIE, readPass } from "@/server/kudi";
export default async function Page() {
  const p = readPass((await cookies()).get(PENDING_COOKIE)?.value ?? "");
  if (!p) redirect("/connexion?kudi=expire");
  return (
    <main className="grid min-h-dvh place-items-center p-5"><div className="card w-full max-w-md p-7"><Logo />
      <h1 className="mt-6 font-display text-2xl font-bold">Ouvrir Jigi pour {p.tenant.name}</h1>
      <p className="mb-5 mt-2 text-sm text-ink-muted">Un espace Jigi sera créé et relié à votre organisation Kudi. Vos collègues y entreront avec leur compte Kudi. Jigi ne reçoit que le nom et l&apos;adresse des personnes, jamais vos données comptables.</p>
      <AuthForm action="/kudi/activate" next="/" submit="Créer l'espace Jigi" fields={[]} /></div></main>
  );
}

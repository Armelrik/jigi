import Link from "next/link";
import { notFound } from "next/navigation";
import { ShieldCheck } from "lucide-react";
import { ConsoleScreen } from "@/components/console";
import { operatorAccess } from "@/server/operator";
import { requirePageSession } from "@/server/session";
export const metadata = { title: "Console" };
export default async function Page() {
  const a = await operatorAccess(await requirePageSession());
  if (a === "no") notFound();
  if (a === "ok") return <ConsoleScreen />;
  return <div className="mx-auto max-w-xl p-6 md:p-12"><div className="card space-y-4 p-6"><ShieldCheck className="h-8 w-8 text-link" /><h1 className="font-display text-xl font-bold">Protégez d&apos;abord votre compte</h1><p className="text-ink-muted">La console donne accès à tous les espaces clients. Confirmez votre adresse e-mail et activez la double authentification dans les paramètres.</p><Link href="/parametres" className="btn-primary">Ouvrir les paramètres</Link></div></div>;
}

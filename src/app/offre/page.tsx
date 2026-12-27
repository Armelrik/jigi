import Link from "next/link";
import { LangSwitch } from "@/components/auth/lang";
import { Logo } from "@/components/logo";
import { OfferForm } from "@/components/offer-form";
import { i18n, pageTitle } from "@/server/i18n";
import { currentSession } from "@/server/session";
export const generateMetadata = pageTitle("Demander une offre");
export default async function Page({ searchParams }: { searchParams: Promise<{ besoin?: string }> }) {
  const [{ t }, { besoin }, s] = await Promise.all([i18n(), searchParams, currentSession()]);
  return <main className="mx-auto max-w-2xl px-4 py-8 md:py-14"><Link href={s ? "/" : "/presentation"} aria-label="Jigi"><Logo /></Link><h1 className="mt-10 font-display text-3xl font-bold">{t("Demander une offre")}</h1><p className="mb-6 mt-2 text-ink-muted">{t("Dites-nous ce qu'il vous faut. Vous ne payez rien en envoyant ce formulaire.")}</p><div className="card relative overflow-hidden p-5 md:p-7"><OfferForm kind={besoin === "kudi" ? "KUDI" : besoin === "autre" ? "OTHER" : "COMPANY"} start={{ company: s?.tenantName ?? "", name: s?.name ?? "", email: s?.email ?? "" }} /></div><LangSwitch /></main>;
}

import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { z } from "zod";
import { Logo } from "@/components/logo";
import { PrintButton } from "@/components/print-button";
import { can } from "@/domain/roles";
import { addDays } from "@/domain/billing";
import { toInvoice } from "@/server/billing";
import { withOperator, withTenant, withUser } from "@/server/db";
import { i18n } from "@/server/i18n";
import { operatorAccess } from "@/server/operator";
import { requirePageSession } from "@/server/session";

/** Facture d'un espace que la personne administre, même si un autre est ouvert ; ou toute facture depuis la console. */
const load = cache(async (id: string) => {
  const s = await requirePageSession(), where = { id };
  if (!z.uuid().safeParse(id).success) return null;
  for (const m of await withUser(s.userId, (tx) => tx.membership.findMany({ where: { userId: s.userId, status: "ACTIVE" }, select: { tenantId: true, role: true } }))) {
    const i = can(m.role, "org.manage") ? await withTenant(m.tenantId, (tx) => tx.invoice.findFirst({ where: { ...where, spaceId: m.tenantId } })) : null;
    if (i) return toInvoice(i);
  }
  const i = (await operatorAccess(s)) === "ok" ? await withOperator(s.userId, (tx) => tx.invoice.findUnique({ where })) : null;
  return i && toInvoice(i);
});
type Props = { params: Promise<{ id: string }> };
export async function generateMetadata({ params }: Props) { return { title: (await load((await params).id))?.number ?? "Jigi" }; }
export default async function Page({ params }: Props) {
  const i = await load((await params).id), { t, locale } = await i18n();
  if (!i) notFound();
  const money = (n: number) => `${n.toLocaleString(locale).replace(/\u202f/g, "\u00a0")} FCFA`, date = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString(locale, { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }), pre = "whitespace-pre-line text-sm text-ink-muted";
  return <main className="mx-auto max-w-3xl px-4 py-8 print:max-w-none print:p-0">
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3 print:hidden"><Link href="/parametres" className="btn-soft">{t("Retour à Jigi")}</Link><PrintButton /></div>
    <article className="facture card space-y-8 p-6 md:p-10">
      <header className="flex flex-wrap items-start justify-between gap-6"><Logo /><div className="sm:text-right"><h1 className="font-display text-2xl font-bold">{t`Facture ${i.number}`}</h1><p className="text-sm text-ink-muted">{t`Émise le ${date(i.at)}`}</p><p className="mt-2 font-semibold">{i.state === "PAID" ? t`Payée le ${date(i.paidOn!)}` : i.state === "CANCELLED" ? t("Annulée") : t`À payer avant le ${date(i.dueOn)}`}</p></div></header>
      <div className="grid gap-6 sm:grid-cols-2"><div><p className="text-sm font-medium text-ink-muted">{t("Émetteur")}</p><b>{i.issuer.name}</b><p className={pre}>{i.issuer.details}</p></div><div><p className="text-sm font-medium text-ink-muted">{t("Client")}</p><b>{i.customer.name}</b><p className={pre}>{i.customer.details}</p></div></div>
      <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="border-b border-line text-left"><th className="py-2 pr-4 font-semibold">{t("Désignation")}</th><th className="py-2 pr-4 text-right font-semibold">{t("Par mois")}</th><th className="py-2 pr-4 text-right font-semibold">{t("Mois")}</th><th className="py-2 text-right font-semibold">{t("Montant HT")}</th></tr></thead>
        <tbody><tr className="border-b border-line align-top"><td className="py-3 pr-4">{t`Jigi, offre Entreprise, ${i.users} utilisateurs`}<span className="block text-ink-muted">{t`Du ${date(i.start)} au ${date(addDays(i.end, -1))}`}</span></td><td className="whitespace-nowrap py-3 pr-4 text-right tabular-nums">{money(i.monthly)}</td><td className="py-3 pr-4 text-right tabular-nums">{i.months}</td><td className="whitespace-nowrap py-3 text-right tabular-nums">{money(i.net)}</td></tr></tbody></table></div>
      <dl className="ml-auto max-w-xs space-y-2 text-sm tabular-nums"><div className="flex justify-between gap-6"><dt>{t("Total HT")}</dt><dd>{money(i.net)}</dd></div>{i.tax > 0 && <div className="flex justify-between gap-6"><dt>{t`TVA ${i.taxRate.toLocaleString(locale)} %`}</dt><dd>{money(i.tax)}</dd></div>}<div className="flex justify-between gap-6 border-t border-line pt-2 text-lg font-bold"><dt>{i.state === "DUE" ? t("À payer") : t("Total")}</dt><dd>{money(i.total)}</dd></div></dl>
      {i.issuer.taxNote && <p className="text-xs text-ink-muted">{i.issuer.taxNote}</p>}
      {i.state === "DUE" && <div><p className="font-semibold">{t("Comment payer")}</p><p className={pre}>{i.issuer.payment}</p><p className="mt-2 text-sm">{t`Indiquez ${i.number} avec votre paiement.`}</p></div>}
    </article></main>;
}

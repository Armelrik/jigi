import "server-only";
import { randomUUID } from "node:crypto";
import { after } from "next/server";
import { amounts, day, nextPeriod, remindersDue, renewalDue } from "@/domain/billing";
import { PRICES } from "@/domain/plans";
import type { Invoice } from "@/generated/prisma/client";
import { withTenant, type Tx } from "./db";
import { deliver } from "./email";
import { appUrl } from "./env";
import { ApiError } from "./http";
import { translator } from "./i18n";

export interface Issuer { name: string; details: string; payment: string; taxNote: string }
const date = (d: string) => new Date(`${d}T00:00:00Z`), today = () => day(new Date());

export const toInvoice = (i: Invoice) => ({
  id: i.id, number: i.number, issuer: i.issuer as unknown as Issuer, customer: i.customer as unknown as { name: string; details: string }, users: i.users, months: i.months, start: day(i.periodStart), end: day(i.periodEnd),
  monthly: i.monthly, net: i.net, taxRate: Number(i.taxRate), tax: i.tax, total: i.total, state: i.state as "DUE" | "PAID" | "CANCELLED", late: i.state === "DUE" && day(i.dueOn) < today(), dueOn: day(i.dueOn), paidOn: i.paidOn && day(i.paidOn), method: i.method, reference: i.reference, spaceId: i.spaceId, at: day(i.createdAt),
});
export type InvoiceDto = ReturnType<typeof toInvoice>;
export const invoicesOf = async (tx: Tx, spaceId: string) => (await tx.invoice.findMany({ where: { spaceId }, orderBy: [{ periodStart: "desc" }, { createdAt: "desc" }], take: 60 })).map(toInvoice);

const lock = (tx: Tx, spaceId: string) => tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`billing:${spaceId}`}))`;
const lastEnd = async (tx: Tx, spaceId: string) => { const i = await tx.invoice.findFirst({ where: { spaceId, state: { not: "CANCELLED" } }, orderBy: { periodEnd: "desc" } }); return i && day(i.periodEnd); };
/** Facture la période suivante. Tout y est recopié : un changement ultérieur de prix, d'émetteur ou de client ne la modifie pas. */
async function create(tx: Tx, spaceId: string, months: number): Promise<Invoice | null> {
  const s = await tx.billingSettings.findUnique({ where: { id: 1 } }), org = await tx.organization.findUniqueOrThrow({ where: { id: spaceId } });
  if (!s) return null;
  const users = Math.max(org.memberLimit ?? 0, PRICES.companyUsers), p = nextPeriod(await lastEnd(tx, spaceId), today(), months), year = Number(today().slice(0, 4));
  // Compteur pris dans la transaction : numéros continus, sans trou en cas d'échec.
  const [{ last } = { last: 1 }] = await tx.$queryRaw<{ last: number }[]>`INSERT INTO invoice_counters AS c (year, last) VALUES (${year}, 1) ON CONFLICT (year) DO UPDATE SET last = c.last + 1 RETURNING last`;
  return tx.invoice.create({ data: {
    id: randomUUID(), spaceId, number: `JIGI-${year}-${String(last).padStart(4, "0")}`, issuer: { name: s.name, details: s.details, payment: s.payment, taxNote: s.taxNote }, customer: { name: org.name, details: org.billingDetails ?? "" },
    users, months, periodStart: date(p.start), periodEnd: date(p.end), dueOn: date(p.dueOn), taxRate: s.taxRate, ...amounts(users, months, Number(s.taxRate)),
  } });
}

const owners = (tx: Tx) => tx.membership.findMany({ where: { role: "OWNER", status: "ACTIVE", user: { emailVerifiedAt: { not: null } } }, select: { user: { select: { email: true, locale: true } } } });
async function mail(i: Invoice, to: Awaited<ReturnType<typeof owners>>, reminder: boolean) {
  for (const { user } of to) {
    if (!user.email) continue;
    const { t, locale } = translator(user.locale), d = (x: Date) => x.toLocaleDateString(locale, { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }), sum = i.total.toLocaleString(locale).replace(/\u202f/g, "\u00a0"), who = (i.customer as { name: string }).name;
    await deliver({ to: user.email, subject: reminder ? t`Rappel : facture Jigi ${i.number} à régler` : t`Facture Jigi ${i.number}`, intro: `${t`${who} : ${sum} FCFA à régler avant le ${d(i.dueOn)}.`}\n\n${(i.issuer as unknown as Issuer).payment}`, button: t("Voir la facture"), url: `${appUrl()}/factures/${i.id}`, note: t("Indiquez le numéro de la facture avec votre paiement. Si vous avez déjà payé, ignorez ce message.") });
  }
}

export async function issueInvoice(spaceId: string, months: number) {
  const r = await withTenant(spaceId, async (tx) => {
    await lock(tx, spaceId);
    if (!(await tx.organization.findUnique({ where: { id: spaceId } }))?.billing) throw new ApiError(409, "not_billed", "Passez d'abord cet espace à l'offre Entreprise.");
    if (await tx.invoice.count({ where: { spaceId, state: "DUE" } })) throw new ApiError(409, "invoice_due", "Une facture attend déjà son paiement pour cet espace.");
    const i = await create(tx, spaceId, months);
    if (!i) throw new ApiError(409, "issuer_missing", "Remplissez d'abord les réglages de facturation.");
    return { i, to: await owners(tx) };
  });
  after(() => mail(r.i, r.to, false));
  return toInvoice(r.i);
}

/** Renouvellement et relances d'un espace. Les marques sont posées avant l'envoi, pour ne jamais écrire deux fois. */
export async function runBilling(spaceId: string) {
  const r = await withTenant(spaceId, async (tx) => {
    const org = await tx.organization.findUnique({ where: { id: spaceId } });
    if (!org?.billing) return null;
    await lock(tx, spaceId);
    const due = await tx.invoice.findMany({ where: { spaceId, state: "DUE" } }), late: Invoice[] = [];
    for (const i of due) { const n = remindersDue(day(i.dueOn), today()); if (n > i.reminders) { await tx.invoice.update({ where: { id: i.id }, data: { reminders: n } }); late.push(i); } }
    // Tant qu'une facture reste due, aucune autre ne s'ajoute.
    const fresh = !due.length && renewalDue(await lastEnd(tx, spaceId), today()) ? await create(tx, spaceId, org.billingMonths) : null;
    return { late, fresh, to: await owners(tx) };
  });
  if (r?.fresh) await mail(r.fresh, r.to, false);
  for (const i of r?.late ?? []) await mail(i, r!.to, true);
}
const last = new Map<string, number>();
/** Au plus une fois par heure et par serveur, quand un membre est actif ou que la console s'ouvre. */
export function billingLater(...spaces: string[]) {
  const go = spaces.filter((id) => Date.now() - (last.get(id) ?? 0) > 3_600_000);
  if (!go.length) return;
  if (last.size > 5000) last.clear();
  for (const id of go) last.set(id, Date.now());
  after(async () => { for (const id of go) try { await runBilling(id); } catch (e) { console.error(JSON.stringify({ at: "billing", error: (e as Error).name })); } });
}

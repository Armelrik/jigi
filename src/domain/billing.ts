import { PRICES } from "./plans";
/** Factures de l'offre Entreprise. Dates en jours calendaires UTC (« 2027-01-31 »), montants en FCFA entiers. */
export const monthlyPrice = (users: number) => PRICES.company + Math.max(0, users - PRICES.companyUsers) * PRICES.extraUser;
export const PERIODS = [1, 3, 6, 12] as const;

export const day = (d: Date) => d.toISOString().slice(0, 10);
export const addDays = (d: string, n: number) => { const t = new Date(`${d}T00:00:00Z`); t.setUTCDate(t.getUTCDate() + n); return day(t); };
/** Même jour, n mois plus tard ; le dernier jour du mois s'il n'existe pas (31 janvier → 28 février). */
export function addMonths(d: string, n: number) {
  const [y, m, j] = d.split("-").map(Number) as [number, number, number], last = new Date(Date.UTC(y, m - 1 + n + 1, 0));
  return day(new Date(Date.UTC(last.getUTCFullYear(), last.getUTCMonth(), Math.min(j, last.getUTCDate()))));
}

export function amounts(users: number, months: number, taxRate: number) {
  const monthly = monthlyPrice(users), net = monthly * months, tax = Math.round((net * taxRate) / 100);
  return { monthly, net, tax, total: net + tax };
}
/** La période suivante continue la dernière facturée, ou part d'aujourd'hui si elle est déjà finie. */
export function nextPeriod(lastEnd: string | null, today: string, months: number) {
  const start = lastEnd && lastEnd > today ? lastEnd : today;
  return { start, end: addMonths(start, months), dueOn: start > addDays(today, 7) ? start : addDays(today, 7) };
}
/** Facture suivante préparée 10 jours avant la fin de la dernière période facturée. */
export const renewalDue = (lastEnd: string | null, today: string) => !!lastEnd && addDays(lastEnd, -10) <= today;
/** Nombre de relances que la facture devrait déjà avoir reçues : le jour de l'échéance, puis 7 jours après. */
export const remindersDue = (dueOn: string, today: string) => (today >= addDays(dueOn, 7) ? 2 : today >= dueOn ? 1 : 0);

import "server-only";
import type { AudienceView } from "@/domain/audience";
import { db, withOperator } from "./db";

/** Une page vue de plus (fonction de la base : l'application ne peut ni lire ni modifier les compteurs autrement). */
export const countView = (v: AudienceView, country: string) =>
  db().$executeRaw`SELECT jigi.count_view(${v.path}, ${v.source}, ${country}, ${v.device}, ${v.lang}, ${v.visit})`;

const sum = (rows: { views: number; visits: number }[]) => rows.reduce((t, r) => ({ views: t.views + r.views, visits: t.visits + r.visits }), { views: 0, visits: 0 });
const top = <K extends string>(rows: (Record<K, string> & { views: number; visits: number })[], key: K, limit = 10) => {
  const m = new Map<string, { views: number; visits: number }>();
  for (const r of rows) { const x = m.get(r[key]) ?? { views: 0, visits: 0 }; m.set(r[key], { views: x.views + r.views, visits: x.visits + r.visits }); }
  return [...m].map(([label, v]) => ({ label, ...v })).sort((a, b) => b.visits - a.visits || b.views - a.views).slice(0, limit);
};

/** Audience des pages publiques pour la console : la base ne montre les compteurs qu'aux personnes qui gèrent Jigi. */
export async function audience(userId: string, days: number) {
  const since = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate() - (days - 1)));
  const { rows, requests } = await withOperator(userId, async (tx) => ({
    rows: await tx.siteAudienceDaily.findMany({ where: { day: { gte: since } } }),
    requests: await tx.offerRequest.count({ where: { createdAt: { gte: since } } }),
  }));
  const series = Array.from({ length: days }, (_, i) => {
    const d = new Date(since.getTime() + i * 86_400_000).toISOString().slice(0, 10);
    return { day: d, ...sum(rows.filter((r) => r.day.toISOString().slice(0, 10) === d)) };
  });
  return {
    days, total: sum(rows), requests, series,
    pages: top(rows, "path"), sources: top(rows, "source"), countries: top(rows, "country"), devices: top(rows, "device"),
  };
}
export type Audience = Awaited<ReturnType<typeof audience>>;

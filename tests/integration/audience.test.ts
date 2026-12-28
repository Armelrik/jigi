import "dotenv/config";
import { randomUUID } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db, withOperator } from "@/server/db";
import { audience, countView } from "@/server/audience";

/** Compteurs d'audience : l'application ajoute une vue par la fonction de la base, seule la console les lit. */
describe.skipIf(!process.env.APP_DATABASE_URL || !process.env.DATABASE_URL)("audience en base", () => {
  const owner = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
  const q = <T,>(sql: string, ...args: unknown[]) => owner.$queryRawUnsafe<T[]>(sql, ...args);
  let operator: string, other: string;
  const source = `test-${randomUUID().slice(0, 8)}`;
  beforeAll(async () => {
    const mk = async () => (await db().user.create({ data: { email: `${randomUUID()}@exemple.test`, displayName: "Test" } })).id;
    operator = await mk(); other = await mk();
    await owner.$executeRawUnsafe("INSERT INTO operators (user_id) VALUES ($1::uuid)", operator);
  });
  afterAll(async () => {
    await owner.$executeRawUnsafe("DELETE FROM site_audience_daily WHERE source = $1", source);
    await owner.$executeRawUnsafe("DELETE FROM users WHERE id IN ($1::uuid, $2::uuid)", operator, other);
    await owner.$disconnect();
  });

  it("deux vues dont une visite : un seul compteur du jour", async () => {
    await countView({ path: "/presentation", source, device: "mobile", lang: "fr", visit: true }, "TG");
    await countView({ path: "/presentation", source, device: "mobile", lang: "fr", visit: false }, "TG");
    const rows = await q("SELECT views, visits, country FROM site_audience_daily WHERE source = $1", source);
    expect(rows).toEqual([{ views: 2, visits: 1, country: "TG" }]);
  });
  it("l'application ne peut ni écrire directement ni lire sans être opérateur", async () => {
    await expect(db().$executeRaw`INSERT INTO site_audience_daily (day, path, source, country, device, lang, views) VALUES (CURRENT_DATE, '/offre', ${source}, '--', 'mobile', 'fr', 999)`).rejects.toThrow();
    await expect(db().$executeRaw`UPDATE site_audience_daily SET views = 0`).rejects.toThrow();
    expect(await db().siteAudienceDaily.count()).toBe(0);
    expect(await withOperator(other, (tx) => tx.siteAudienceDaily.count())).toBe(0);
    expect(await withOperator(operator, (tx) => tx.siteAudienceDaily.count({ where: { source } }))).toBe(1);
  });
  it("la console agrège la période", async () => {
    const a = await audience(operator, 7);
    expect(a.series).toHaveLength(7);
    expect(a.sources.find((s) => s.label === source)).toEqual({ label: source, views: 2, visits: 1 });
    expect(a.series.at(-1)!.views).toBeGreaterThanOrEqual(2);
  });
});

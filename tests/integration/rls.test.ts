import "dotenv/config";
import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it, vi } from "vitest";
vi.mock("@/server/http", () => ({ ApiError: class extends Error { constructor(public status: number, public code: string, m: string) { super(m); } } }));
import { db, withLookup, withTenant, withUser } from "@/server/db";
import { createOrganization } from "@/server/org";

/** La base refuse seule tout accès croisé, même si le code applicatif oubliait un filtre. */
describe.skipIf(!process.env.APP_DATABASE_URL)("isolation en base", () => {
  let a: { tenantId: string; membershipId: string }, b: typeof a, ua: string, code: string;
  beforeAll(async () => {
    const mk = () => db().$transaction(async (tx) => { const u = await tx.user.create({ data: { email: `${randomUUID()}@exemple.test`, displayName: "Test" } }); return { u: u.id, ...(await createOrganization(tx, { name: "Même nom", ownerId: u.id })) }; });
    const x = await mk(); a = x; ua = x.u; b = await mk(); code = randomUUID().slice(0, 22);
    await withTenant(b.tenantId, (tx) => tx.meeting.create({ data: { tenantId: b.tenantId, hostId: b.membershipId, kind: "INSTANT", title: "Secret", code, startAt: new Date(), timezone: "UTC" } }));
  });
  it("sans contexte, aucune ligne", async () => { for (const t of ["organization", "membership", "conversation", "message", "meeting", "auditLog", "invitation"] as const) expect(await (db()[t] as unknown as { count: () => Promise<number> }).count()).toBe(0); });
  it("toutes les tables métier sont protégées", async () => {
    const rows = await db().$queryRaw<{ relname: string }[]>`SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace JOIN information_schema.columns k ON k.table_name = c.relname AND k.column_name = 'tenant_id' WHERE n.nspname = 'public' AND c.relkind = 'r' AND NOT (c.relrowsecurity AND c.relforcerowsecurity)`;
    expect(rows).toEqual([]);
    expect((await db().$queryRaw<{ b: boolean }[]>`SELECT rolbypassrls OR rolsuper AS b FROM pg_roles WHERE rolname = current_user`)[0]!.b).toBe(false);
  });
  it("lecture, modification et suppression croisées sans effet", async () => {
    await withTenant(a.tenantId, async (tx) => {
      expect(await tx.membership.findUnique({ where: { id: b.membershipId } })).toBeNull();
      expect((await tx.meeting.updateMany({ where: { code }, data: { title: "volé" } })).count).toBe(0);
      expect((await tx.conversation.deleteMany({ where: { tenantId: b.tenantId } })).count).toBe(0);
      expect(await tx.organization.count()).toBe(1);
    });
  });
  it("écriture au nom d'une autre organisation refusée", async () => { await expect(withTenant(a.tenantId, (tx) => tx.auditLog.create({ data: { tenantId: b.tenantId, action: "faux" } }))).rejects.toThrow(); });
  it("lien entre deux organisations impossible", async () => { await expect(withTenant(a.tenantId, (tx) => tx.meeting.create({ data: { tenantId: a.tenantId, hostId: a.membershipId, kind: "INSTANT", title: "x", code: randomUUID().slice(0, 22), startAt: new Date(), timezone: "UTC", invites: { create: { membershipId: b.membershipId } } } }))).rejects.toThrow(); });
  it("une personne ne voit que ses organisations ; un code n'ouvre que sa réunion", async () => {
    expect((await withUser(ua, (tx) => tx.organization.findMany())).map((o) => o.id)).toEqual([a.tenantId]);
    expect(await withLookup(code, (tx) => tx.meeting.count())).toBe(1); expect(await withLookup("%", (tx) => tx.meeting.count())).toBe(0);
  });
  it("audit et consommation en ajout seul", async () => { await expect(withTenant(a.tenantId, (tx) => tx.auditLog.deleteMany())).rejects.toThrow(); await expect(withTenant(a.tenantId, (tx) => tx.usageEvent.updateMany({ data: { quantity: 0 } }))).rejects.toThrow(); });
});

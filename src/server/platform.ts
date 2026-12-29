import "server-only";
import { z } from "zod";
import { PERIODS, day } from "@/domain/billing";
import { PLANS, PRICES, memberLimit } from "@/domain/plans";
import { Day, Email } from "@/lib/schemas";
import { audit } from "./audit";
import { billingLater, toInvoice } from "./billing";
import { withOperator, withTenant } from "./db";
import { storageUsed } from "./files";
import { ApiError, notFound } from "./http";
import { monthlyMinutes } from "./meetings";
import { recordedMinutes } from "./recordings";
import type { AppSession } from "./session";

const text = (max: number) => z.string().trim().max(max, "Texte trop long.");
export type Mode = "FREE" | "COMPANY" | "GIFT" | "KUDI";
type Org = { plan: keyof typeof PLANS; billing: boolean; planGranted: boolean; kudiTenantId: string | null };
const mode = (o: Org): Mode => (o.billing ? "COMPANY" : o.planGranted ? "GIFT" : o.kudiTenantId ? "KUDI" : "FREE");

export async function overview(s: AppSession) {
  const r = await withOperator(s.userId, async (tx) => ({
    orgs: await tx.organization.findMany({ orderBy: { createdAt: "desc" }, take: 5000 }),
    members: await tx.membership.groupBy({ by: ["tenantId"], where: { status: "ACTIVE" }, _count: true, _max: { lastSeenAt: true } }),
    owners: await tx.membership.findMany({ where: { role: "OWNER", status: "ACTIVE" }, select: { tenantId: true, user: { select: { displayName: true, email: true, phone: true } } } }),
    invoices: (await tx.invoice.findMany({ orderBy: { createdAt: "desc" }, take: 5000 })).map(toInvoice),
    requests: await tx.offerRequest.findMany({ orderBy: { createdAt: "desc" }, take: 200 }),
    settings: await tx.billingSettings.findUnique({ where: { id: 1 } }),
  }));
  billingLater(...r.orgs.filter((o) => o.billing).map((o) => o.id));
  const members = new Map(r.members.map((m) => [m.tenantId, m])), owner = new Map(r.owners.map((o) => [o.tenantId, o.user]));
  return {
    spaces: r.orgs.map((o) => ({
      id: o.id, name: o.name, mode: mode(o), plan: PLANS[o.plan].name, kudi: !!o.kudiTenantId, createdAt: o.createdAt.toISOString(), members: members.get(o.id)?._count ?? 0, limit: memberLimit(o.plan, o.memberLimit), lastSeenAt: members.get(o.id)?._max.lastSeenAt?.toISOString() ?? null,
      owner: owner.get(o.id) ? { name: owner.get(o.id)!.displayName, email: owner.get(o.id)!.email ?? owner.get(o.id)!.phone ?? "" } : null, billingMonths: o.billingMonths, billingDetails: o.billingDetails ?? "", paidUntil: r.invoices.filter((i) => i.spaceId === o.id && i.state === "PAID").map((i) => i.end).sort().at(-1) ?? null,
    })),
    invoices: r.invoices, requests: r.requests.map((q) => ({ ...q, createdAt: q.createdAt.toISOString() })), settings: r.settings && { ...r.settings, taxRate: Number(r.settings.taxRate) }, today: day(new Date()),
  };
}
export type Overview = Awaited<ReturnType<typeof overview>>;

/** Consommation d'un espace : des totaux, jamais un contenu. */
export const usage = (spaceId: string) => withTenant(spaceId, async (tx) => {
  const o = await tx.organization.findUnique({ where: { id: spaceId } });
  if (!o) throw notFound("Espace");
  const p = PLANS[o.plan];
  return { minutes: { used: await monthlyMinutes(tx), limit: p.minutes }, recording: { used: await recordedMinutes(tx), limit: p.recording }, storage: { used: await storageUsed(tx), limit: p.storage } };
});

export const SpaceInput = z.object({ mode: z.enum(["FREE", "COMPANY", "GIFT", "KUDI"]), users: z.coerce.number().int().min(PRICES.companyUsers, "10 utilisateurs au minimum.").max(5000).optional(), months: z.coerce.number().pipe(z.literal(PERIODS)).optional(), details: text(1000).optional() });
export async function setOffer(s: AppSession, spaceId: string, b: z.infer<typeof SpaceInput>) {
  await withTenant(spaceId, async (tx) => {
    const o = await tx.organization.findUnique({ where: { id: spaceId } });
    if (!o) throw notFound("Espace");
    if (b.mode === "KUDI" && !o.kudiTenantId) throw new ApiError(409, "not_kudi", "Cet espace n'est pas relié à Kudi.");
    const users = b.users ?? PRICES.companyUsers;
    await tx.organization.update({ where: { id: spaceId }, data: {
      billingDetails: b.details === undefined ? undefined : b.details || null, billingMonths: b.months,
      ...(b.mode === "COMPANY" ? { plan: "TEAM", memberLimit: users, billing: true, planGranted: true }
        : b.mode === "GIFT" ? { plan: "ENTERPRISE", memberLimit: null, billing: false, planGranted: true }
        : b.mode === "FREE" ? { plan: "FREE", memberLimit: null, billing: false, planGranted: false }
        // L'offre actuelle reste en place jusqu'à la prochaine entrée depuis Kudi, qui la recalcule.
        : { billing: false, planGranted: false }),
    } });
    await audit(tx, { tenantId: spaceId, actorId: s.userId, action: "organization.plan", detail: { from: mode(o), to: b.mode, users: b.mode === "COMPANY" ? users : null } });
  });
}

export const InvoiceInput = z.discriminatedUnion("action", [
  z.object({ action: z.literal("pay"), paidOn: Day, method: z.enum(["MOBILE", "TRANSFER", "CASH", "OTHER"]), reference: text(120).optional() }), z.object({ action: z.literal("unpay") }), z.object({ action: z.literal("cancel") }),
]);
export async function changeInvoice(s: AppSession, id: string, b: z.infer<typeof InvoiceInput>) {
  if (b.action === "pay" && b.paidOn > day(new Date())) throw new ApiError(422, "invalid", "La date du paiement est dans le futur.");
  const { count } = await withOperator(s.userId, (tx) => tx.invoice.updateMany({
    where: { id, state: b.action === "unpay" ? "PAID" : "DUE" },
    data: b.action === "pay" ? { state: "PAID", paidOn: new Date(`${b.paidOn}T00:00:00Z`), method: b.method, reference: b.reference || null } : b.action === "unpay" ? { state: "DUE", paidOn: null, method: null, reference: null } : { state: "CANCELLED" },
  }));
  if (!count) throw new ApiError(409, "stale", "Cette facture a déjà changé. Rechargez la page.");
}

export const SettingsInput = z.object({ name: text(160).min(2, "Indiquez le nom de l'émetteur."), details: text(1000).min(5, "Indiquez l'adresse et les identifiants de l'émetteur."), payment: text(1000).min(5, "Indiquez comment payer."), taxRate: z.coerce.number().min(0).max(100), taxNote: text(400) });
export const saveSettings = (s: AppSession, b: z.infer<typeof SettingsInput>) => withOperator(s.userId, async (tx) => { await tx.billingSettings.upsert({ where: { id: 1 }, create: { id: 1, ...b }, update: b }); });

export const RequestState = z.object({ state: z.enum(["NEW", "CONTACTED", "WON", "LOST"]) });
export const RequestInput = z.object({
  kind: z.enum(["COMPANY", "KUDI", "OTHER"]), company: text(120).min(2, "Indiquez le nom de l'entreprise."), name: text(80).min(2, "Indiquez votre nom."), email: Email, phone: text(40).optional(),
  users: z.preprocess((v) => (v === "" ? undefined : v), z.coerce.number().int().min(1).max(100_000).optional()), message: text(1500).optional(), site: z.string().max(200).optional(),
});

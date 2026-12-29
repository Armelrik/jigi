import "server-only";
import { randomUUID } from "node:crypto";
import type { Role } from "@/domain/roles";
import { memberLimit, type PlanCode } from "@/domain/plans";
import { channelSlug } from "@/domain/text";
import { audit } from "./audit";
import { enterTenant, type Tx } from "./db";
import { ApiError } from "./http";
import { toLang } from "@/lib/i18n/core";
import { translator } from "./i18n";

const GENERAL = { fr: "général", en: "general" };
/** Crée une organisation, son propriétaire et le canal « général », dans la transaction de l'appelant. */
export async function createOrganization(tx: Tx, p: { name: string; ownerId: string; plan?: PlanCode; kudiTenantId?: string; memberLimit?: number | null }) {
  const id = randomUUID();
  await enterTenant(tx, id);
  const slug = `${channelSlug(p.name) || "espace"}-${id.slice(0, 6)}`;
  await tx.organization.create({ data: { id, name: p.name, slug, plan: p.plan ?? "FREE", kudiTenantId: p.kudiTenantId, memberLimit: p.memberLimit } });
  const owner = await tx.user.findUniqueOrThrow({ where: { id: p.ownerId }, select: { locale: true } });
  const m = await tx.membership.create({ data: { tenantId: id, userId: p.ownerId, role: "OWNER" } });
  await tx.conversation.create({ data: { tenantId: id, kind: "CHANNEL", name: GENERAL[toLang(owner.locale)], topic: translator(owner.locale).t("Annonces et échanges de toute l'équipe"), createdBy: m.id, members: { create: { membershipId: m.id } } } });
  await audit(tx, { tenantId: id, actorId: p.ownerId, action: "organization.create" });
  return { tenantId: id, membershipId: m.id };
}

/** Ajoute (ou réactive) un membre dans la limite de l'offre et le place dans « général ». Contexte d'organisation requis. */
export async function addMember(tx: Tx, tenantId: string, userId: string, role: Role, viaKudi = false) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`members:${tenantId}`}))`;
  const existing = await tx.membership.findUnique({ where: { tenantId_userId: { tenantId, userId } } });
  if (existing?.status === "ACTIVE") return existing;
  const org = await tx.organization.findUniqueOrThrow({ where: { id: tenantId } });
  const max = memberLimit(org.plan, org.memberLimit);
  if (max !== null && (await tx.membership.count({ where: { status: "ACTIVE" } })) >= max) throw new ApiError(409, "member_limit", `Cette organisation a atteint la limite de ${max} membres de son offre.`);
  // Un lien de mot de passe remis par un autre espace ne doit pas ouvrir celui-ci.
  await tx.userToken.deleteMany({ where: { userId, purpose: "HELP" } });
  const m = existing
    ? await tx.membership.update({ where: { id: existing.id }, data: { status: "ACTIVE", role, kudiSuspendedAt: null, kudiDetached: !viaKudi && !!existing.kudiSuspendedAt } })
    : await tx.membership.create({ data: { tenantId, userId, role } });
  const general = await tx.conversation.findFirst({ where: { kind: "CHANNEL", visibility: "PUBLIC", name: { in: Object.values(GENERAL) } }, orderBy: { createdAt: "asc" } });
  if (general) await tx.conversationMember.createMany({ data: [{ tenantId, conversationId: general.id, membershipId: m.id, lastReadSeq: general.lastSeq }], skipDuplicates: true });
  await audit(tx, { tenantId, actorId: userId, action: "member.join", target: m.id, detail: { role } });
  return m;
}

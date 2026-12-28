import { randomUUID } from "node:crypto";
import { z } from "zod";
import { can } from "@/domain/roles";
import { channelSlug } from "@/domain/text";
import { audit } from "@/server/audit";
import { listConversations, openDm } from "@/server/chat";
import { withTenant } from "@/server/db";
import { createGroup } from "@/server/groups";
import { ApiError, authed, forbidden } from "@/server/http";
import { dispatchLater } from "@/server/scheduled";
import { addChannel, teamMembers } from "@/server/teams";

export const GET = authed(({ s }) => { dispatchLater(s.tenantId); return withTenant(s.tenantId, (tx) => listConversations(tx, s)); });
const Body = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("DM"), memberId: z.uuid() }),
  z.object({ kind: z.literal("GROUP"), name: z.string().trim().max(80).optional(), memberIds: z.array(z.uuid()).max(200) }),
  z.object({ kind: z.literal("CHANNEL"), name: z.string().trim().max(80), topic: z.string().trim().max(200).optional(), visibility: z.enum(["PUBLIC", "PRIVATE"]).default("PUBLIC"), memberIds: z.array(z.uuid()).max(200).default([]), teamId: z.uuid().optional() }),
]);
export const POST = authed(async ({ s, read }) => {
  const b = await read(Body);
  return withTenant(s.tenantId, async (tx) => {
    if (b.kind === "DM") return { id: await openDm(tx, s, b.memberId) };
    if (b.kind === "GROUP") return createGroup(tx, s, b);
    if (!can(s.role, "channels.create")) throw forbidden();
    const team = b.teamId ? await teamMembers(tx, s, b.teamId) : null, name = channelSlug(b.name);
    if (name.length < 2) throw new ApiError(422, "name", "Choisissez un nom d'au moins deux lettres.");
    // Verrou : deux créations simultanées du même nom donnent un message clair, pas une erreur de base.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`channel:${s.tenantId}:${name}`}))`;
    if (await tx.conversation.findFirst({ where: { kind: "CHANNEL", name } })) throw new ApiError(409, "exists", "Ce nom de canal est déjà pris.");
    if (team) return { id: await addChannel(tx, s, name, b.topic || null, team, b.teamId!) };
    const valid = await tx.membership.findMany({ where: { id: { in: b.memberIds }, status: "ACTIVE" }, select: { id: true } });
    const id = randomUUID();
    await tx.conversation.create({ data: { id, tenantId: s.tenantId, kind: "CHANNEL", name, topic: b.topic || null, visibility: b.visibility, createdBy: s.membershipId } });
    await tx.conversationMember.createMany({ data: [...new Set([s.membershipId, ...valid.map((v) => v.id)])].map((membershipId) => ({ tenantId: s.tenantId, conversationId: id, membershipId })) });
    await audit(tx, { tenantId: s.tenantId, actorId: s.userId, action: "channel.create", target: id, detail: { visibility: b.visibility } });
    return { id };
  });
});

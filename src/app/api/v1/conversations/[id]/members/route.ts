import { z } from "zod";
import { audit } from "@/server/audit";
import { access, canRemoveMembers } from "@/server/chat";
import { withTenant } from "@/server/db";
import { GROUP_MAX, groupFull, handOver } from "@/server/groups";
import { ApiError, authed, forbidden, notFound } from "@/server/http";
import { memberChannel, publish } from "@/server/realtime";

/** Sans membre indiqué : rejoindre un canal public. Sinon : ajouter quelqu'un, quand on est soi-même dans le canal. */
export const POST = authed(async ({ s, params, read }) => {
  const { memberId } = await read(z.object({ memberId: z.uuid().optional() }));
  await withTenant(s.tenantId, async (tx) => {
    const { conv, member } = await access(tx, s, params.id!);
    if (conv.kind === "DM") throw new ApiError(409, "dm", "Une discussion privée ne peut pas être élargie.");
    const id = memberId ?? s.membershipId;
    if (memberId && !member) throw forbidden("Rejoignez le canal d'abord.");
    if (!(await tx.membership.findFirst({ where: { id, status: "ACTIVE" } }))) throw notFound("Membre");
    if (conv.kind === "GROUP") {
      await tx.$queryRaw`SELECT id FROM conversations WHERE id = ${conv.id}::uuid FOR UPDATE`;
      if ((await tx.conversationMember.count({ where: { conversationId: conv.id, membershipId: { not: id } } })) >= GROUP_MAX) throw groupFull();
    }
    if (conv.teamId && !(await tx.teamMember.findUnique({ where: { teamId_membershipId: { teamId: conv.teamId, membershipId: id } } }))) throw new ApiError(409, "team", "Ce canal est réservé à son équipe : ajoutez d'abord la personne à l'équipe.");
    // Un canal privé montre son historique aux nouveaux membres ; seul le compteur de non-lus part de maintenant.
    await tx.conversationMember.createMany({ data: [{ tenantId: s.tenantId, conversationId: conv.id, membershipId: id, lastReadSeq: conv.lastSeq }], skipDuplicates: true });
    await audit(tx, { tenantId: s.tenantId, actorId: s.userId, action: conv.kind === "GROUP" ? "group.member_add" : "channel.member_add", target: conv.id });
    publish([memberChannel(s.tenantId, id)], { tenantId: s.tenantId, type: "conversation.changed", entityId: conv.id });
  });
});
/** Quitter un canal, ou en retirer un membre (créateur du canal et administrateurs). */
export const DELETE = authed(async ({ s, params, query }) => {
  await withTenant(s.tenantId, async (tx) => {
    const { conv } = await access(tx, s, params.id!);
    const id = query.get("memberId") ?? s.membershipId;
    if (!z.uuid().safeParse(id).success) throw notFound("Membre");
    if (conv.kind === "DM") throw new ApiError(409, "dm", "Impossible de quitter une discussion privée.");
    if (id !== s.membershipId && !canRemoveMembers(s, conv)) throw forbidden();
    await tx.conversationMember.deleteMany({ where: { conversationId: conv.id, membershipId: id } });
    if (conv.kind === "GROUP") await handOver(tx, [id]);
    await audit(tx, { tenantId: s.tenantId, actorId: s.userId, action: conv.kind === "GROUP" ? "group.member_remove" : "channel.member_remove", target: conv.id });
    publish([memberChannel(s.tenantId, id)], { tenantId: s.tenantId, type: "conversation.changed", entityId: conv.id });
  });
});

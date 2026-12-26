import { z } from "zod";
import { access } from "@/server/chat";
import { withTenant } from "@/server/db";
import { cancelMissedLater } from "@/server/missed";
import { authed } from "@/server/http";
export const POST = authed(async ({ s, params, read }) => {
  const { seq } = await read(z.object({ seq: z.number().int().min(0) }));
  await withTenant(s.tenantId, async (tx) => {
    const { conv } = await access(tx, s, params.id!);
    const to = Math.min(seq, conv.lastSeq); // ne recule jamais, ne dépasse jamais le dernier message
    const key = { conversationId_membershipId: { conversationId: conv.id, membershipId: s.membershipId } }, m = await tx.conversationMember.findUnique({ where: key });
    if (m && m.lastReadSeq < m.mailedSeq && m.mailedSeq <= to) cancelMissedLater(s.tenantId, s.membershipId);
    await tx.conversationMember.updateMany({ where: { conversationId: conv.id, membershipId: s.membershipId, lastReadSeq: { lt: to } }, data: { lastReadSeq: to } });
  });
});

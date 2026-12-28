import { z } from "zod";
import { sendMessage } from "@/server/chat";
import { withTenant } from "@/server/db";
import { authed, rateLimit } from "@/server/http";
const Body = z.object({ clientId: z.uuid(), question: z.string().trim().min(1, "Écrivez une question.").max(300), options: z.array(z.string().trim().min(1).max(120)).min(2, "Proposez au moins deux réponses.").max(10), multiple: z.boolean().default(false), anonymous: z.boolean().default(false) })
  .refine((b) => new Set(b.options.map((o) => o.toLowerCase())).size === b.options.length, "Deux réponses sont identiques.");
export const POST = authed(async ({ s, params, read }) => {
  const { clientId, question, ...poll } = await read(Body);
  await rateLimit(`msg:${s.membershipId}`, 60, 1);
  return withTenant(s.tenantId, (tx) => sendMessage(tx, s, params.id!, { clientId, body: question, poll }));
});

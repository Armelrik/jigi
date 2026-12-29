import { z } from "zod";
import { FILES_PER_MESSAGE } from "@/domain/files";
import { readMessages, sendMessage } from "@/server/chat";
import { withTenant } from "@/server/db";
import { authed, rateLimit } from "@/server/http";

const num = (v: string | null) => (v !== null && /^\d{1,9}$/.test(v) ? Number(v) : undefined);
export const GET = authed(({ s, params, query }) => withTenant(s.tenantId, (tx) => readMessages(tx, s, params.id!, { before: num(query.get("before")), after: num(query.get("after")) })));
export const POST = authed(async ({ s, params, read }) => {
  const b = await read(z.object({ clientId: z.uuid(), body: z.string().trim().max(8000, "Le message est trop long (8 000 caractères au plus).").default(""), replyToId: z.uuid().optional(), announce: z.boolean().default(false), fileIds: z.array(z.uuid()).max(FILES_PER_MESSAGE).default([]) }).refine((m) => m.body || m.fileIds.length, "Le message est vide."));
  await rateLimit(`msg:${s.membershipId}`, 60, 1);
  return withTenant(s.tenantId, (tx) => sendMessage(tx, s, params.id!, b));
});

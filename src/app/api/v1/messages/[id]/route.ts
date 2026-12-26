import { z } from "zod";
import { audit } from "@/server/audit";
import { deleteMessage, editMessage } from "@/server/chat";
import { withTenant } from "@/server/db";
import { authed } from "@/server/http";
export const PATCH = authed(async ({ s, params, read }) => {
  const { body } = await read(z.object({ body: z.string().trim().min(1, "Le message est vide.").max(8000) }));
  await withTenant(s.tenantId, (tx) => editMessage(tx, s, params.id!, body));
});
export const DELETE = authed(async ({ s, params }) => {
  await withTenant(s.tenantId, async (tx) => {
    if (await deleteMessage(tx, s, params.id!)) await audit(tx, { tenantId: s.tenantId, actorId: s.userId, action: "message.moderate", target: params.id });
  });
});

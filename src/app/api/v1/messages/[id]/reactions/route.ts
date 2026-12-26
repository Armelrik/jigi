import { z } from "zod";
import { react } from "@/server/chat";
import { withTenant } from "@/server/db";
import { authed } from "@/server/http";
export const POST = authed(async ({ s, params, read }) => {
  const { emoji } = await read(z.object({ emoji: z.enum(["👍", "❤️", "😂", "🎉", "👀", "✅"]) }));
  await withTenant(s.tenantId, (tx) => react(tx, s, params.id!, emoji));
});

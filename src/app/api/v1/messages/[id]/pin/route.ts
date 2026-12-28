import { z } from "zod";
import { pinMessage } from "@/server/chat";
import { withTenant } from "@/server/db";
import { authed } from "@/server/http";
export const POST = authed(async ({ s, params, read }) => {
  const { pinned } = await read(z.object({ pinned: z.boolean() }));
  await withTenant(s.tenantId, (tx) => pinMessage(tx, s, params.id!, pinned));
});

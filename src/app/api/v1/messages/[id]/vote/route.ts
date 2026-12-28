import { z } from "zod";
import { vote } from "@/server/chat";
import { withTenant } from "@/server/db";
import { authed } from "@/server/http";
export const POST = authed(async ({ s, params, read }) => {
  const { optionIds } = await read(z.object({ optionIds: z.array(z.uuid()).max(10) }));
  await withTenant(s.tenantId, (tx) => vote(tx, s, params.id!, optionIds));
});

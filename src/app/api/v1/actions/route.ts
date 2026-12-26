import { z } from "zod";
import { ActionFields } from "@/lib/schemas";
import { createAction, myActions } from "@/server/daily";
import { withTenant } from "@/server/db";
import { authed } from "@/server/http";
export const GET = authed(({ s }) => withTenant(s.tenantId, (tx) => myActions(tx, s)));
export const POST = authed(async ({ s, read }) => {
  const { dailyId, ...p } = await read(ActionFields.extend({ dailyId: z.uuid() }));
  return withTenant(s.tenantId, (tx) => createAction(tx, s, dailyId, p));
});

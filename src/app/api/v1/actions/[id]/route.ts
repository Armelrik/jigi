import { z } from "zod";
import { ActionFields } from "@/lib/schemas";
import { deleteAction, updateAction } from "@/server/daily";
import { withTenant } from "@/server/db";
import { authed } from "@/server/http";
export const PATCH = authed(async ({ s, params, read }) => {
  const p = await read(ActionFields.partial().extend({ status: z.enum(["TODO", "DOING", "DONE"]).optional() }));
  await withTenant(s.tenantId, (tx) => updateAction(tx, s, params.id!, p));
});
export const DELETE = authed(({ s, params }) => withTenant(s.tenantId, (tx) => deleteAction(tx, s, params.id!)));

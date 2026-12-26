import { z } from "zod";
import { db, withUser } from "@/server/db";
import { authed, notFound } from "@/server/http";
/** Change d'organisation active : seulement parmi celles dont la personne est membre. */
export const POST = authed(async ({ s, read }) => {
  const { id } = await read(z.object({ id: z.uuid() }));
  if (!(await withUser(s.userId, (tx) => tx.membership.findFirst({ where: { tenantId: id, userId: s.userId, status: "ACTIVE" } })))) throw notFound("Organisation");
  await db().session.update({ where: { id: s.id }, data: { activeTenantId: id } });
});

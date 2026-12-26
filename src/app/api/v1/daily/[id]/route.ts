import { z } from "zod";
import { DailySettings, Day } from "@/lib/schemas";
import { readRun, updateDaily } from "@/server/daily";
import { withTenant } from "@/server/db";
import { authed } from "@/server/http";
export const GET = authed(({ s, params, query }) => withTenant(s.tenantId, (tx) => readRun(tx, s, params.id!, Day.safeParse(query.get("jour")).data)));
export const PATCH = authed(async ({ s, params, read }) => {
  const p = await read(DailySettings.partial().extend({ active: z.boolean().optional() }));
  await withTenant(s.tenantId, (tx) => updateDaily(tx, s, params.id!, p));
});

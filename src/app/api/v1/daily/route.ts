import { z } from "zod";
import { DailySettings } from "@/lib/schemas";
import { createDaily, listDailies } from "@/server/daily";
import { withTenant } from "@/server/db";
import { authed } from "@/server/http";
export const GET = authed(({ s }) => withTenant(s.tenantId, (tx) => listDailies(tx, s)));
export const POST = authed(async ({ s, read }) => {
  const { conversationId, ...p } = await read(DailySettings.extend({ conversationId: z.uuid("Choisissez un canal.") }));
  return withTenant(s.tenantId, (tx) => createDaily(tx, s, conversationId, p));
});

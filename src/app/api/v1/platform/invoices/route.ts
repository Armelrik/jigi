import { z } from "zod";
import { PERIODS } from "@/domain/billing";
import { issueInvoice } from "@/server/billing";
import { operated } from "@/server/operator";
export const POST = operated(async ({ read }) => { const b = await read(z.object({ spaceId: z.uuid(), months: z.coerce.number().pipe(z.literal(PERIODS)) })); return issueInvoice(b.spaceId, b.months); });

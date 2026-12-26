import { z } from "zod";
import { authed } from "@/server/http";
import { reviewMinutes } from "@/server/recordings";
const Points = z.array(z.object({ text: z.string().trim().min(1).max(1000), at: z.number().int().min(0).nullable() })).max(300);
/** Décision de l'organisateur sur la proposition de l'IA. */
export const POST = authed(async ({ s, params, read }) => reviewMinutes(s, params.id!, await read(z.object({
  approve: z.boolean(), minutes: z.object({ summary: Points, decisions: Points, questions: Points, actions: Points }),
  actions: z.array(z.object({ title: z.string().trim().min(1).max(200), assigneeId: z.uuid(), dueOn: z.iso.date().nullable().optional() })).max(50),
}))));

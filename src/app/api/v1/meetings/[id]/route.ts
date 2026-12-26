import { z } from "zod";
import { authed } from "@/server/http";
import { updateMeeting } from "@/server/meetings";
export const PATCH = authed(async ({ s, params, read }) => updateMeeting(s, params.id!, await read(z.object({ title: z.string().trim().min(1).max(120).optional(), description: z.string().trim().max(2000).optional(), startAt: z.iso.datetime({ offset: true }).optional(), durationMin: z.number().int().min(5).max(720).optional() }))));
export const DELETE = authed(({ s, params, query }) => updateMeeting(s, params.id!, { cancel: true, following: query.has("suivantes") }));

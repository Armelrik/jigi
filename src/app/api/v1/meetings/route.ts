import { z } from "zod";
import { REPEAT_MAX } from "@/domain/calendar";
import { Email, TimeZone } from "@/lib/schemas";
import { withTenant } from "@/server/db";
import { authed, rateLimit } from "@/server/http";
import { createMeeting, listMeetings } from "@/server/meetings";

export const GET = authed(({ s, query }) => withTenant(s.tenantId, (tx) => listMeetings(tx, s, query.get("scope") === "past" ? "past" : "upcoming")));
const Body = z.object({
  kind: z.enum(["INSTANT", "SCHEDULED", "CALL"]), title: z.string().trim().max(120).optional(), description: z.string().trim().max(2000).optional(), startAt: z.iso.datetime({ offset: true, message: "Date invalide." }).optional(),
  durationMin: z.number().int().min(5).max(720).optional(), inviteeIds: z.array(z.uuid()).max(100).optional(), guestEmails: z.array(Email).max(20).optional(), lobby: z.boolean().optional(), recordable: z.boolean().optional(), audioOnly: z.boolean().optional(), conversationId: z.uuid().optional(), teamId: z.uuid().optional(),
  repeat: z.object({ every: z.enum(["WORKDAYS", "WEEKLY", "BIWEEKLY"]), count: z.number().int().min(2).max(REPEAT_MAX), timezone: TimeZone }).optional(),
});
export const POST = authed(async ({ s, read }) => {
  const b = await read(Body);
  await rateLimit(`meeting:${s.membershipId}`, 60, 60);
  return createMeeting(s, b);
});

import { z } from "zod";
import { authed } from "@/server/http";
import { controlMeeting } from "@/server/meetings";
export const POST = authed(async ({ s, params, read }) => {
  const b = await read(z.object({ action: z.enum(["admit", "deny", "remove", "cohost", "lock", "unlock", "lobby_on", "lobby_off", "end"]), attendeeId: z.uuid().optional() }));
  await controlMeeting(s, params.id!, b.action, b.attendeeId);
});

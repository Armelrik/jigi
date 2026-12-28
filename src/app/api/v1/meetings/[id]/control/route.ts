import { z } from "zod";
import { authed } from "@/server/http";
import { controlMeeting } from "@/server/meetings";
export const POST = authed(async ({ s, params, read }) => {
  const b = await read(z.object({ action: z.enum(["admit", "deny", "remove", "cohost", "lock", "unlock", "lobby_on", "lobby_off", "end", "mute", "mute_all", "camera_off", "stop_share", "lower_hands", "mics_open", "mics_closed", "share_open", "share_closed", "speak", "unspeak"]), attendeeId: z.uuid().optional() }));
  await controlMeeting(s, params.id!, b.action, b.attendeeId);
});

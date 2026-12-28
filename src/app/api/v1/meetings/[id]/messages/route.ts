import { authed } from "@/server/http";
import { meetingMessages } from "@/server/meetings";
/** Discussion d'une réunion, relue après coup par ses participants et les personnes conviées. */
export const GET = authed(({ s, params }) => meetingMessages(s, params.id!));

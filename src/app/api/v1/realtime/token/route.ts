import { authed } from "@/server/http";
import { memberChannel, realtimeToken } from "@/server/realtime";
/** Jeton court, en lecture seule, pour le seul canal personnel du membre. */
export const POST = authed(async ({ s }) => {
  const channel = memberChannel(s.tenantId, s.membershipId);
  return { token: await realtimeToken(s.membershipId, [channel]), channel };
});

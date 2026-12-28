import { listPins } from "@/server/chat";
import { withTenant } from "@/server/db";
import { authed } from "@/server/http";
export const GET = authed(({ s, params }) => withTenant(s.tenantId, (tx) => listPins(tx, s, params.id!)));

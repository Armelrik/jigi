import { pendingAnnouncements } from "@/server/chat";
import { withTenant } from "@/server/db";
import { authed } from "@/server/http";
export const GET = authed(({ s }) => withTenant(s.tenantId, (tx) => pendingAnnouncements(tx, s)));

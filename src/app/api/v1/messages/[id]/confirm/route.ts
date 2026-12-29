import { confirmAnnouncement } from "@/server/chat";
import { withTenant } from "@/server/db";
import { authed } from "@/server/http";
export const POST = authed(({ s, params }) => withTenant(s.tenantId, (tx) => confirmAnnouncement(tx, s, params.id!)));

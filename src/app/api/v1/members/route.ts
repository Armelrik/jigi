import { withTenant } from "@/server/db";
import { authed } from "@/server/http";
import { listPeople } from "@/server/people";
export const GET = authed(({ s }) => withTenant(s.tenantId, (tx) => listPeople(tx, s.role)));

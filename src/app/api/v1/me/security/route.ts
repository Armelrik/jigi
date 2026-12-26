import { authed } from "@/server/http";
import { securityOf } from "@/server/security";
export const GET = authed(({ s }) => securityOf(s));

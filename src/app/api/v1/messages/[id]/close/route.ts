import { closePoll } from "@/server/chat";
import { withTenant } from "@/server/db";
import { authed } from "@/server/http";
/** Termine un sondage : les résultats restent, plus personne ne vote. */
export const POST = authed(({ s, params }) => withTenant(s.tenantId, (tx) => closePoll(tx, s, params.id!)));

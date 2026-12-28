import { withTenant } from "@/server/db";
import { authed } from "@/server/http";
import { settle } from "@/server/scheduled";
/** Envoyer sans attendre l'heure prévue. */
export const POST = authed(({ s, params }) => withTenant(s.tenantId, (tx) => settle(tx, s, params.id!, true)));
export const DELETE = authed(({ s, params }) => withTenant(s.tenantId, (tx) => settle(tx, s, params.id!, false)));

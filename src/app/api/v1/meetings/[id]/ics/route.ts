import { authed } from "@/server/http";
import { icsFor } from "@/server/meetings";
export const GET = authed(async ({ s, params }) => new Response(await icsFor(s, params.id!), { headers: { "content-type": "text/calendar; charset=utf-8", "content-disposition": 'attachment; filename="reunion.ics"', "cache-control": "no-store" } }));

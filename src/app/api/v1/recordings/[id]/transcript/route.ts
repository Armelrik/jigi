import { authed } from "@/server/http";
import { transcriptFile } from "@/server/recordings";
export const GET = authed(async ({ s, params }) => { const f = await transcriptFile(s, params.id!); return new Response(`\uFEFF${f.text}`, { headers: { "content-type": "text/plain; charset=utf-8", "content-disposition": f.name, "Cache-Control": "no-store" } }); });

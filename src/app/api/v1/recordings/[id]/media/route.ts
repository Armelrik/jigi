import { NextResponse } from "next/server";
import { authed } from "@/server/http";
import { recordingUrl } from "@/server/recordings";
export const GET = authed(async ({ s, params, query }) => new NextResponse(null, { status: 303, headers: { Location: await recordingUrl(s, params.id!, { video: query.has("video"), save: query.has("telecharger") }), "Cache-Control": "no-store" } }));

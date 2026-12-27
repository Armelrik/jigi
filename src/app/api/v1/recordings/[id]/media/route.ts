import { NextResponse } from "next/server";
import { authed } from "@/server/http";
import { recordingUrl } from "@/server/recordings";
/** Redirige vers le fichier ; avec `lien`, donne l'adresse signée à l'application mobile, dont le lecteur n'envoie pas de jeton. */
export const GET = authed(async ({ s, params, query }) => {
  const url = await recordingUrl(s, params.id!, { video: query.has("video"), save: query.has("telecharger") });
  return query.has("lien") ? NextResponse.json({ url }, { headers: { "Cache-Control": "no-store" } }) : new NextResponse(null, { status: 303, headers: { Location: url, "Cache-Control": "no-store" } });
});

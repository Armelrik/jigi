import { NextResponse } from "next/server";
import { z } from "zod";
import { withTenant } from "@/server/db";
import { fileInto } from "@/server/folders";
import { discardUpload, fileUrl, finishUpload } from "@/server/files";
import { authed } from "@/server/http";
/** Redirige vers un lien signé court ; l'application mobile demande l'adresse en JSON. */
export const GET = authed(async ({ s, params, query, req }) => {
  const { url, inline } = await fileUrl(s, params.id!, query.has("apercu"));
  if (req.headers.get("accept")?.includes("application/json")) return { url };
  return new NextResponse(null, { status: 303, headers: { Location: url, "Cache-Control": inline ? "private, max-age=240" : "no-store" } });
});
/** Confirme la fin de l'envoi. */
export const POST = authed(({ s, params }) => finishUpload(s, params.id!));
export const DELETE = authed(({ s, params }) => discardUpload(s, params.id!));
/** Classe le fichier dans un dossier, ou l'en sort. */
export const PATCH = authed(async ({ s, params, read }) => { const { folderId } = await read(z.object({ folderId: z.uuid().nullable() })); await withTenant(s.tenantId, (tx) => fileInto(tx, s, params.id!, folderId)); });

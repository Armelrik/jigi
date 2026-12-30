import { NextResponse } from "next/server";
import { z } from "zod";
import { voletPath } from "@/domain/volet";
import { appUrl } from "@/server/env";
import { sameAsKudi } from "@/server/kudi";
/** Entrée du volet : garde la session si c'est la même personne dans le même espace, sinon repasse par Kudi. */
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams, vers = voletPath(q.get("vers")) ?? "/volet", id = z.object({ espace: z.uuid(), personne: z.uuid() }).safeParse(Object.fromEntries(q));
  const ready = id.success && (await sameAsKudi(id.data.espace, id.data.personne));
  return NextResponse.redirect(`${appUrl()}${ready ? vers : `/kudi/demarrer?volet=${encodeURIComponent(vers)}`}`, { headers: { "Cache-Control": "no-store" } });
}

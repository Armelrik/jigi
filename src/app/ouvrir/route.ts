import { NextResponse } from "next/server";
import { db, withUser } from "@/server/db";
import { currentSession } from "@/server/session";

const TO = /^\/(reunions(\/[0-9a-f-]{36})?|daily|parametres|messages(\/[0-9a-f-]{36})?|r\/[\w-]{22})$/;
const ORG = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
/** Ouverture d'une notification : passe d'abord dans l'espace concerné, si la personne en est membre. */
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams, org = q.get("espace") ?? "", to = TO.test(q.get("vers") ?? "") ? q.get("vers")! : "/";
  const go = (path: string) => new NextResponse(null, { status: 303, headers: { Location: path, "Cache-Control": "no-store" } });
  const s = await currentSession();
  if (!s) return go(`/connexion?suite=${ORG.test(org) ? encodeURIComponent(`/ouvrir?espace=${org}&vers=${encodeURIComponent(to)}`) : to}`);
  if (org !== s.tenantId) {
    if (!ORG.test(org) || !(await withUser(s.userId, (tx) => tx.membership.findFirst({ where: { tenantId: org, userId: s.userId, status: "ACTIVE" } })))) return go("/");
    await db().session.update({ where: { id: s.id }, data: { activeTenantId: org } });
  }
  return go(to);
}

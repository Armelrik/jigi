import { NextResponse } from "next/server";
import { appUrl } from "@/server/env";
import { redeemHandoff } from "@/server/handoff";
import { currentSession, openSession } from "@/server/session";
/** Jeton refusé : la page de la réunion s'ouvre quand même, comme pour un invité. */
export async function GET(req: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params, p = await redeemHandoff(new URL(req.url).searchParams.get("jeton") ?? "", code).catch(() => null);
  if (p && (await currentSession())?.userId !== p.userId) await openSession(p.userId, p.tenantId);
  return NextResponse.redirect(`${appUrl()}/r/${encodeURIComponent(code)}`, { status: 303, headers: { "Referrer-Policy": "no-referrer" } });
}

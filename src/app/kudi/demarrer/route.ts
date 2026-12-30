import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { newToken } from "@/server/crypto";
import { appUrl, kudiConfig } from "@/server/env";
import { voletPath } from "@/domain/volet";
import { STATE_COOKIE, VOLET_COOKIE } from "@/server/kudi";
export async function GET(req: Request) {
  const volet = voletPath(new URL(req.url).searchParams.get("volet"));
  const c = kudiConfig();
  if (!c) return NextResponse.redirect(`${appUrl()}/connexion?kudi=indisponible`);
  const state = newToken();
  const jar = await cookies(), opts = { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/kudi", maxAge: 600 } as const;
  jar.set(STATE_COOKIE, state, opts);
  if (volet) jar.set(VOLET_COOKIE, volet, { ...opts, maxAge: 120 }); else jar.delete({ name: VOLET_COOKIE, path: "/kudi" });
  return NextResponse.redirect(`${c.url}/api/jigi/autoriser?state=${state}`);
}

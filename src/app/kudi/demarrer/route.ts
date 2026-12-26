import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { newToken } from "@/server/crypto";
import { appUrl, kudiConfig } from "@/server/env";
import { STATE_COOKIE } from "@/server/kudi";
export async function GET() {
  const c = kudiConfig();
  if (!c) return NextResponse.redirect(`${appUrl()}/connexion?kudi=indisponible`);
  const state = newToken();
  (await cookies()).set(STATE_COOKIE, state, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/kudi", maxAge: 600 });
  return NextResponse.redirect(`${c.url}/api/jigi/autoriser?state=${state}`);
}

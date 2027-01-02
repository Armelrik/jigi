import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { seal } from "@/server/crypto";
import { appUrl, kudiConfig } from "@/server/env";
import { APP_COOKIE, isChallenge } from "@/server/app-login";
import { voletPath } from "@/domain/volet";
import { PENDING_COOKIE, STATE_COOKIE, VOLET_COOKIE, burn, enterFromKudi, readPass } from "@/server/kudi";
import { currentSession } from "@/server/session";

export async function GET(req: Request) {
  const go = (path: string) => NextResponse.redirect(`${appUrl()}${path}`);
  const p = readPass(new URL(req.url).searchParams.get("passe") ?? "");
  const jar = await cookies();
  const state = jar.get(STATE_COOKIE)?.value;
  // Ouvert dans le volet de Kudi : on y reste, y compris pour expliquer un refus.
  const volet = voletPath(jar.get(VOLET_COOKIE)?.value), refuse = (why: string) => go(volet ? `/kudi/volet?raison=${why}` : `/connexion?kudi=${why}`);
  jar.delete({ name: STATE_COOKIE, path: "/kudi" }); jar.delete({ name: VOLET_COOKIE, path: "/kudi" });
  if (!p || !state || p.state !== state || p.exp * 1000 < Date.now() || !(await burn(p.jti))) return refuse("expire");
  const r = await enterFromKudi(p, (await currentSession())?.userId ?? null);
  if (r.ok) return go(volet ?? (isChallenge(jar.get(APP_COOKIE)?.value) ? "/kudi/application" : "/"));
  if (volet) return refuse(r.reason === "not_activated" && r.canActivate ? "activer" : r.reason);
  if (r.reason === "not_activated" && r.canActivate) {
    jar.set(PENDING_COOKIE, seal({ ...p, exp: Math.floor(Date.now() / 1000) + 600 }, kudiConfig()!.secret), { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 600 });
    return go("/kudi/activer");
  }
  return refuse(r.reason);
}

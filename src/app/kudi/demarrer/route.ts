import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { newToken } from "@/server/crypto";
import { appUrl, kudiConfig } from "@/server/env";
import { APP_COOKIE, isChallenge } from "@/server/app-login";
import { voletPath } from "@/domain/volet";
import { STATE_COOKIE, VOLET_COOKIE } from "@/server/kudi";
/**
 * `app` : empreinte envoyée par l'application Android. `choisir` : la personne choisit sa société dans Kudi si elle en a
 * plusieurs (`web` depuis la page de connexion, `1` au retour de Kudi). `suite` : reprise après une connexion à Jigi.
 */
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams, volet = voletPath(q.get("volet")), app = q.get("app"), choose = q.has("choisir") || isChallenge(app);
  const c = kudiConfig();
  if (!c) return NextResponse.redirect(`${appUrl()}/connexion?kudi=indisponible`);
  const state = newToken();
  const jar = await cookies(), opts = { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/kudi", maxAge: 600 } as const;
  jar.set(STATE_COOKIE, state, opts);
  if (volet) jar.set(VOLET_COOKIE, volet, { ...opts, maxAge: 120 }); else jar.delete({ name: VOLET_COOKIE, path: "/kudi" });
  if (isChallenge(app)) jar.set(APP_COOKIE, app, { ...opts, maxAge: 900 }); else if (q.get("choisir") !== "1" && !q.has("suite")) jar.delete({ name: APP_COOKIE, path: "/kudi" });
  return NextResponse.redirect(`${c.url}/api/jigi/autoriser?state=${state}${choose ? "&choisir=1" : ""}`);
}

import { NextResponse } from "next/server";
import { z } from "zod";
import { unreadForKudi } from "@/server/kudi";
/** Appel de serveur à serveur : le jeton chiffré par Kudi tient lieu d'authentification. */
export async function POST(req: Request) {
  const b = z.object({ token: z.string().max(4_000) }).safeParse(await req.json().catch(() => null)), r = b.success ? await unreadForKudi(b.data.token) : null;
  return r ? NextResponse.json(r, { headers: { "Cache-Control": "no-store" } }) : NextResponse.json({ error: "refusé" }, { status: 401 });
}

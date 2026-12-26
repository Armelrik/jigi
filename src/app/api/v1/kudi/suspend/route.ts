import { NextResponse } from "next/server";
import { z } from "zod";
import { suspendFromKudi } from "@/server/kudi";
/** Appel de serveur à serveur : le jeton chiffré par Kudi tient lieu d'authentification. */
export async function POST(req: Request) {
  const b = z.object({ token: z.string().max(200_000) }).safeParse(await req.json().catch(() => null));
  const r = b.success ? await suspendFromKudi(b.data.token) : null;
  return r ? NextResponse.json(r) : NextResponse.json({ error: "refusé" }, { status: 401 });
}

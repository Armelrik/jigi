import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { dispatch } from "@/server/scheduled";
import { runDue } from "@/server/wake";
export const dynamic = "force-dynamic";
export const maxDuration = 60;
const hash = (s: string) => createHash("sha256").update(s).digest();
/** Appelée chaque minute par l'hébergeur (vercel.json), avec le secret CRON_SECRET. */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 32 || !timingSafeEqual(hash(req.headers.get("authorization") ?? ""), hash(`Bearer ${secret}`))) return NextResponse.json({ code: "unauthenticated" }, { status: 401 });
  try { return NextResponse.json(await runDue(dispatch), { headers: { "Cache-Control": "no-store" } }); }
  catch (e) { console.error(JSON.stringify({ at: "cron", error: (e as Error).name })); return NextResponse.json({ code: "internal" }, { status: 500 }); }
}

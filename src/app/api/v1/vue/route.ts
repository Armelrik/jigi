import { NextResponse, type NextRequest } from "next/server";
import { countryOf, isBot, normalizeView, type RawView } from "@/domain/audience";
import { countView } from "@/server/audience";

export const dynamic = "force-dynamic";
/**
 * Page vue d'une page publique (envoyée par le navigateur) : incrémente le compteur du jour. Rien de personnel n'est
 * gardé ; une requête invalide ou d'un robot est ignorée sans erreur (204), pour ne rien révéler.
 */
export async function POST(req: NextRequest) {
  const done = new NextResponse(null, { status: 204 });
  if (isBot(req.headers.get("user-agent"))) return done;
  const text = await req.text().catch(() => "");
  if (text.length > 2000) return done;
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { return done; }
  const v = raw && typeof raw === "object" ? normalizeView(raw as RawView) : null;
  if (v) await countView(v, countryOf(req.headers.get("x-vercel-ip-country"))).catch(() => 0);
  return done;
}

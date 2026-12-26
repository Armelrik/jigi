import { NextResponse } from "next/server";
import { captureEnd, verifyWebhook } from "@/server/media";
import { applyMediaEvent } from "@/server/meetings";
import { applyCapture } from "@/server/recordings";
/** La transcription commence juste après la réponse. */
export const maxDuration = 300;
export async function POST(req: Request) {
  const e = await verifyWebhook(await req.text(), req.headers.get("authorization"));
  if (!e) return NextResponse.json({ error: "signature" }, { status: 401 });
  const end = e.egressInfo && captureEnd(e.egressInfo), tenantId = end?.room.split("_")[0];
  if (end && tenantId) await applyCapture(tenantId, end);
  if (e.room?.name && e.id) await applyMediaEvent({ id: e.id, type: e.event, room: e.room.name, identity: e.participant?.identity, sid: e.participant?.sid, joinedAt: Number(e.participant?.joinedAt ?? 0), at: Number(e.createdAt) });
  return NextResponse.json({ ok: true });
}

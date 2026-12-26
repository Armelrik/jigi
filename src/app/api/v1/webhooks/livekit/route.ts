import { NextResponse } from "next/server";
import { verifyWebhook } from "@/server/media";
import { applyMediaEvent } from "@/server/meetings";
export async function POST(req: Request) {
  const e = await verifyWebhook(await req.text(), req.headers.get("authorization"));
  if (!e) return NextResponse.json({ error: "signature" }, { status: 401 });
  if (e.room?.name && e.id) await applyMediaEvent({ id: e.id, type: e.event, room: e.room.name, identity: e.participant?.identity, sid: e.participant?.sid, joinedAt: Number(e.participant?.joinedAt ?? 0), at: Number(e.createdAt) });
  return NextResponse.json({ ok: true });
}

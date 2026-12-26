import type { Metadata } from "next";
import { RoomScreen } from "@/components/room/room";
import { Logo } from "@/components/logo";
import { roomInfo } from "@/server/meetings";
import { currentSession } from "@/server/session";
export const metadata: Metadata = { title: "Réunion" };
export default async function Page({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const info = await roomInfo(code, await currentSession()).catch((e: { status?: number }) => { if (e.status === 404) return null; throw e; });
  if (!info) return <main className="grid min-h-dvh place-items-center p-6 text-center"><div><Logo /><h1 className="mt-8 font-display text-2xl font-bold">Réunion introuvable</h1><p className="mt-2 text-ink-muted">Vérifiez le lien reçu, ou demandez-en un nouveau.</p></div></main>;
  return <RoomScreen code={code} initial={info} />;
}

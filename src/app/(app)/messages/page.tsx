import type { Metadata } from "next";
import { MessageCircle } from "lucide-react";
export const metadata: Metadata = { title: "Messages" };
export default function Page() { return <div className="grid flex-1 place-items-center bg-surface p-8 text-center text-sm text-ink-muted"><div><MessageCircle className="mx-auto mb-3 h-8 w-8" />Choisissez une conversation, ou créez-en une.</div></div>; }

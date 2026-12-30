"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { Hash, Lock, Plus, Search } from "lucide-react";
import { Avatar, Badge, GroupIcon } from "@/components/ui";
import { useApp, useChatPath, useConversations, usePeople, useTeams } from "@/components/shell/context";
import { cn } from "@/lib/cn";
import type { ConversationDto } from "@/lib/types";
import { t } from "@/lib/i18n";
import { NewConversation } from "./new-conversation";

export function ConversationList({ className }: { className?: string }) {
  const { id } = useParams<{ id?: string }>(), { me, volet } = useApp(), to = useChatPath(), { data } = useConversations(), { data: people = [] } = usePeople(), { data: teams = [] } = useTeams(), [q, setQ] = useState(""), [creating, setCreating] = useState(false);
  const match = (data ?? []).filter((c) => c.name.toLowerCase().includes(q.toLowerCase()));
  const channels = match.filter((c) => c.kind === "CHANNEL").sort((a, b) => Number(b.joined) - Number(a.joined) || a.name.localeCompare(b.name)), dms = match.filter((c) => c.kind !== "CHANNEL");
  const row = (c: ConversationDto) => {
    const other = c.kind === "DM" ? people.find((p) => p.id === (c.memberIds.find((m) => m !== me.membershipId) ?? me.membershipId)) : undefined;
    return (
      <Link key={c.id} href={to.one(c.id)} aria-current={id === c.id ? "page" : undefined} className={cn("flex items-center gap-3 rounded-lg px-3 text-sm", c.kind !== "CHANNEL" ? "py-2" : "py-2.5", id === c.id ? "bg-tint font-semibold text-link" : "hover:bg-surface-muted", c.unread > 0 && "font-semibold", !c.joined && "text-ink-muted")}>
        {c.kind === "DM" ? <Avatar name={c.name} id={other?.id} presence={other?.presence ?? "offline"} size={34} /> : c.kind === "GROUP" ? <GroupIcon size={34} /> : c.visibility === "PRIVATE" ? <Lock className="h-4 w-4" /> : <Hash className="h-4 w-4" />}
        <span className="min-w-0 flex-1 truncate">{c.name}</span><Badge n={c.unread} strong={c.mentions > 0 || c.kind !== "CHANNEL"} />
      </Link>
    );
  };
  return (
    <section className={cn("flex min-h-0 w-full flex-col border-r border-line bg-surface md:w-[300px]", className)} aria-label={t("Conversations")}>
      <div className="space-y-4 p-4 pb-2">
        <div className="flex items-center justify-between"><h1 className="font-display text-xl font-bold">{t("Messages")}</h1><button className="btn-primary px-3 py-2" onClick={() => setCreating(true)}><Plus className="h-4 w-4" />{t("Nouveau")}</button></div>
        <div className="relative"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" /><input className="field pl-9" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("Rechercher une conversation")} aria-label={t("Rechercher une conversation")} /></div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-4">
        <h2 className="px-3 pb-1 pt-3 text-sm font-semibold text-ink-muted">{t("Canaux")}</h2>{channels.filter((c) => !teams.some((x) => x.id === c.teamId)).map(row)}
        {teams.map((x) => ({ x, list: channels.filter((c) => c.teamId === x.id) })).filter((g) => g.list.length).map(({ x, list }) => <div key={x.id} role="group" aria-label={x.name}><h2 className="mt-3 px-3 pb-1 pt-1 text-sm font-semibold text-ink-muted">{volet ? x.name : <Link href={`/equipes/${x.id}`} className="block truncate hover:underline">{x.name}</Link>}</h2>{list.map(row)}</div>)}
        <h2 className="mt-3 border-t border-line px-3 pb-1 pt-4 text-sm font-semibold text-ink-muted">{t("Discussions")}</h2>{dms.map(row)}
        {data && !dms.length && <p className="px-3 py-2 text-sm text-ink-muted">{t("Écrivez à un collègue avec « Nouveau ».")}</p>}
      </div>
      {creating && <NewConversation onClose={() => setCreating(false)} />}
    </section>
  );
}

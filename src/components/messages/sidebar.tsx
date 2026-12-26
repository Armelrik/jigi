"use client";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { Hash, Lock, MessageCircle, Plus, Search } from "lucide-react";
import { Avatar, Badge, ErrorNote, Field, Modal } from "@/components/ui";
import { useApp, useConversations, usePeople, useTeams } from "@/components/shell/context";
import { api, message } from "@/lib/api";
import { cn } from "@/lib/cn";
import type { ConversationDto } from "@/lib/types";
import { t } from "@/lib/i18n";

export function ConversationList({ className }: { className?: string }) {
  const { id } = useParams<{ id?: string }>(), { me } = useApp(), { data } = useConversations(), { data: people = [] } = usePeople(), { data: teams = [] } = useTeams(), [q, setQ] = useState(""), [creating, setCreating] = useState(false);
  const match = (data ?? []).filter((c) => c.name.toLowerCase().includes(q.toLowerCase()));
  const channels = match.filter((c) => c.kind === "CHANNEL").sort((a, b) => Number(b.joined) - Number(a.joined) || a.name.localeCompare(b.name)), dms = match.filter((c) => c.kind === "DM");
  const row = (c: ConversationDto) => {
    const other = c.kind === "DM" ? people.find((p) => p.id === (c.memberIds.find((m) => m !== me.membershipId) ?? me.membershipId)) : undefined;
    return (
      <Link key={c.id} href={`/messages/${c.id}`} aria-current={id === c.id ? "page" : undefined} className={cn("flex items-center gap-3 rounded-lg px-3 text-sm", c.kind === "DM" ? "py-2" : "py-2.5", id === c.id ? "bg-tint font-semibold text-link" : "hover:bg-surface-muted", c.unread > 0 && "font-semibold", !c.joined && "text-ink-muted")}>
        {c.kind === "DM" ? <Avatar name={c.name} presence={other?.presence ?? "offline"} size={34} /> : c.visibility === "PRIVATE" ? <Lock className="h-4 w-4" /> : <Hash className="h-4 w-4" />}
        <span className="min-w-0 flex-1 truncate">{c.name}</span><Badge n={c.unread} strong={c.mentions > 0 || c.kind === "DM"} />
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
        {teams.map((x) => ({ x, list: channels.filter((c) => c.teamId === x.id) })).filter((g) => g.list.length).map(({ x, list }) => <div key={x.id} role="group" aria-label={x.name}><h2 className="mt-3 px-3 pb-1 pt-1 text-sm font-semibold text-ink-muted"><Link href={`/equipes/${x.id}`} className="block truncate hover:underline">{x.name}</Link></h2>{list.map(row)}</div>)}
        <h2 className="mt-3 border-t border-line px-3 pb-1 pt-4 text-sm font-semibold text-ink-muted">{t("Discussions")}</h2>{dms.map(row)}
        {data && !dms.length && <p className="px-3 py-2 text-sm text-ink-muted">{t("Écrivez à un collègue avec « Nouveau ».")}</p>}
      </div>
      {creating && <NewConversation onClose={() => setCreating(false)} />}
    </section>
  );
}

function NewConversation({ onClose }: { onClose: () => void }) {
  const { me } = useApp(), { data: people = [] } = usePeople(), { mutate } = useConversations(), router = useRouter();
  const [tab, setTab] = useState<"DM" | "CHANNEL">("DM"), [name, setName] = useState(""), [topic, setTopic] = useState(""), [priv, setPriv] = useState(false), [picked, setPicked] = useState<string[]>([]), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const create = async (body: object) => { setBusy(true); setError(""); try { const { id } = await api<{ id: string }>("/conversations", "POST", body); await mutate(); onClose(); router.push(`/messages/${id}`); } catch (e) { setError(message(e)); setBusy(false); } };
  const others = people.filter((p) => p.id !== me.membershipId);
  return (
    <Modal title={t("Nouvelle conversation")} onClose={onClose}>
      <div className="mb-4 grid grid-cols-2 gap-1 rounded-lg bg-surface-muted p-1 text-sm font-medium">{(["DM", "CHANNEL"] as const).map((k) => <button key={k} onClick={() => setTab(k)} aria-pressed={tab === k} className={cn("rounded-md py-2", tab === k && "bg-surface shadow-sm")}>{k === "DM" ? t("Discussion") : t("Canal")}</button>)}</div>
      {tab === "DM" ? (
        <div className="space-y-1">{others.map((p) => <button key={p.id} disabled={busy} onClick={() => create({ kind: "DM", memberId: p.id })} className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left text-sm hover:bg-surface-muted"><Avatar name={p.name} presence={p.presence} size={36} /><span><b className="block font-semibold">{p.name}</b><span className="text-xs text-ink-muted">{p.title ?? p.email}</span></span></button>)}
          {!others.length && <p className="py-4 text-center text-sm text-ink-muted">{t("Vous êtes seul dans cet espace. Invitez vos collègues depuis Contacts.")}</p>}<ErrorNote>{error}</ErrorNote></div>
      ) : (
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void create({ kind: "CHANNEL", name, topic, visibility: priv ? "PRIVATE" : "PUBLIC", memberIds: picked }); }}>
          <Field label={t("Nom du canal")}><input className="field" value={name} onChange={(e) => setName(e.target.value)} placeholder={t("projet-lancement")} required autoFocus /></Field>
          <Field label={t("Sujet (facultatif)")}><input className="field" value={topic} onChange={(e) => setTopic(e.target.value)} maxLength={200} /></Field>
          <label className="flex items-start gap-3 text-sm"><input type="checkbox" className="mt-0.5 h-4 w-4" checked={priv} onChange={(e) => setPriv(e.target.checked)} /><span><b className="font-medium">{t("Canal privé")}</b><span className="block text-xs text-ink-muted">{t("Visible uniquement par les membres ajoutés.")}</span></span></label>
          {others.length > 0 && <fieldset><legend className="mb-1.5 text-sm font-medium">{t("Ajouter des membres")}</legend><div className="max-h-44 space-y-1 overflow-y-auto rounded-lg border border-line p-2">{others.map((p) => <label key={p.id} className="flex items-center gap-3 rounded-md px-2 py-1.5 text-sm hover:bg-surface-muted"><input type="checkbox" className="h-4 w-4" checked={picked.includes(p.id)} onChange={(e) => setPicked(e.target.checked ? [...picked, p.id] : picked.filter((x) => x !== p.id))} />{p.name}</label>)}</div></fieldset>}
          <ErrorNote>{error}</ErrorNote><button className="btn-primary w-full" disabled={busy}><MessageCircle className="h-4 w-4" />{t("Créer le canal")}</button>
        </form>
      )}
    </Modal>
  );
}

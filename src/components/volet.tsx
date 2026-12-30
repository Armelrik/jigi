"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Check, Copy, Hash, MessageCircle, Plus, Video } from "lucide-react";
import { AppProvider, useApp, useConversations, useMeetings } from "@/components/shell/context";
import { WhatsApp } from "@/components/share";
import { Avatar, Badge, Empty, ErrorNote, GroupIcon } from "@/components/ui";
import { api, message } from "@/lib/api";
import { cn } from "@/lib/cn";
import { range } from "@/lib/format";
import { t } from "@/lib/i18n";
import { peerId, type MeDto, type MeetingDto } from "@/lib/types";

/** Jigi dans Kudi : seulement les messages et les réunions. Kudi reçoit le nombre de non-lus, jamais un contenu. */
function Frame({ children }: { children: React.ReactNode }) {
  const { me } = useApp(), path = usePathname(), { data } = useConversations(), joined = (data ?? []).filter((c) => c.joined), unread = joined.reduce((n, c) => n + c.unread, 0), kudi = me.kudiUrl ? new URL(me.kudiUrl).origin : null;
  useEffect(() => { if (kudi && data && parent !== window) parent.postMessage({ jigi: "unread", unread }, kudi); }, [kudi, !!data, unread]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!kudi || parent === window) return;
    const on = (e: MessageEvent) => { if (e.origin === kudi && e.source === parent && e.data?.kudi === "theme") document.documentElement.classList.toggle("dark", e.data.dark === true); };
    addEventListener("message", on); parent.postMessage({ jigi: "ready" }, kudi); return () => removeEventListener("message", on);
  }, [kudi]);
  const tab = (href: string, on: boolean, icon: React.ReactNode, label: string) => <Link href={href} aria-current={on ? "page" : undefined} className={cn("flex flex-1 items-center justify-center gap-2 border-b-2 py-2.5 text-sm font-medium", on ? "border-brand-500 text-link" : "border-transparent text-ink-muted")}>{icon}{label}</Link>;
  return <div className="flex h-dvh flex-col bg-surface">
    {!path.startsWith("/volet/messages/") && <nav className="flex shrink-0 border-b border-line" aria-label={t("Navigation principale")}>{tab("/volet", path === "/volet", <MessageCircle className="h-4 w-4" />, t("Messages"))}{tab("/volet/reunions", path === "/volet/reunions", <Video className="h-4 w-4" />, t("Réunions"))}</nav>}
    <main className="flex min-h-0 flex-1">{children}</main></div>;
}
export function VoletShell({ me, children }: { me: MeDto; children: React.ReactNode }) { return <AppProvider me={me} volet><Frame>{children}</Frame></AppProvider>; }

export function VoletMeetings({ title }: { title?: string }) {
  const { data, mutate } = useMeetings(), [made, setMade] = useState<MeetingDto | null>(null), [copied, setCopied] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const link = made ? `${location.origin}/r/${made.code}` : "", list = (data ?? []).filter((m) => m.id !== made?.id);
  const create = async () => { setBusy(true); setError(""); try { setMade((await api<{ meeting: MeetingDto }>("/meetings", "POST", { kind: "INSTANT", title: title || undefined, inviteeIds: [] })).meeting); void mutate(); } catch (e) { setError(message(e)); } setBusy(false); };
  return <div className="min-w-0 flex-1 space-y-4 overflow-y-auto p-4">
    {made ? <section className="card space-y-3 p-4" aria-label={t("Lien de la réunion")}><p className="font-semibold">{made.title}</p><p className="text-xs text-ink-muted">{t("Envoyez ce lien : la personne entre avec son nom, sans créer de compte. Vous l'admettez depuis la réunion.")}</p><input className="field text-xs" readOnly value={link} aria-label={t("Lien de la réunion")} onFocus={(e) => e.target.select()} />
      <div className="flex flex-wrap gap-2"><button className="btn-soft px-2.5 py-1.5 text-xs" onClick={async () => { try { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { setError(t("Copie refusée par le navigateur.")); } }}>{copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}{copied ? t("Lien copié") : t("Copier le lien")}</button><WhatsApp url={link} text={t`Rejoignez ma réunion Jigi : ${made.title}`} /></div>
      <a className="btn-primary w-full" href={`/r/${made.code}`} target="_blank" rel="noopener">{t("Entrer dans la réunion")}</a></section>
      : <button className="btn-primary w-full" disabled={busy} onClick={create}><Plus className="h-4 w-4" />{title || t("Nouvelle réunion")}</button>}
    <ErrorNote>{error}</ErrorNote>
    {data && !list.length && !made && <Empty icon={Video} title={t("Aucune réunion prévue")}>{t("Les réunions de votre équipe apparaîtront ici.")}</Empty>}
    <ul className="space-y-2">{list.map((m) => <li key={m.id} className="flex items-center gap-3 rounded-xl border border-line p-3 text-sm"><span className="min-w-0 flex-1"><b className="block truncate font-semibold">{m.title}</b><span className="text-xs text-ink-muted">{m.state === "LIVE" ? t("En cours") : range(m.startAt, m.durationMin)}</span></span><a className={cn("px-3 py-1.5 text-xs", m.state === "LIVE" ? "btn-primary" : "btn-soft")} href={`/r/${m.code}`} target="_blank" rel="noopener">{t("Rejoindre")}</a></li>)}</ul>
  </div>;
}

/** Choix de la discussion ; le texte y est posé dans le champ de saisie, la personne l'envoie elle-même. */
export function VoletShare({ text }: { text: string }) {
  const { me } = useApp(), { data } = useConversations(), list = (data ?? []).filter((c) => c.joined);
  return <div className="min-w-0 flex-1 overflow-y-auto p-4"><p className="whitespace-pre-wrap break-words rounded-xl bg-surface-muted p-3 text-sm">{text}</p><h1 className="mb-2 mt-4 text-sm font-semibold text-ink-muted">{t("Partager dans…")}</h1>
    {list.map((c) => <Link key={c.id} href={`/volet/messages/${c.id}?texte=${encodeURIComponent(text)}`} className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm hover:bg-surface-muted">{c.kind === "DM" ? <Avatar name={c.name} id={peerId(c, me.membershipId)} size={30} /> : c.kind === "GROUP" ? <GroupIcon size={30} /> : <Hash className="h-4 w-4" />}<span className="min-w-0 flex-1 truncate">{c.name}</span><Badge n={c.unread} /></Link>)}</div>;
}

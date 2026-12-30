"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Fragment, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowLeft, BarChart3, Check, Clock, CornerUpLeft, Hash, Info, Lock, LogOut, Megaphone, MessageCircle, Paperclip, Pencil, Phone, Pin, PinOff, Plus, SendHorizontal, SmilePlus, Trash2, UserPlus, Users, Video, X } from "lucide-react";
import { Avatar, Empty, ErrorNote, GroupIcon, Modal } from "@/components/ui";
import { useApp, useChatPath, useConversations, usePeople } from "@/components/shell/context";
import { FILES_PER_MESSAGE } from "@/domain/files";
import { messageParts, plainText } from "@/domain/text";
import { api, message as errorText } from "@/lib/api";
import { cn } from "@/lib/cn";
import { dayLabel, time } from "@/lib/format";
import type { ConversationDto, FileDto, MeetingDto, MessageDto, Person } from "@/lib/types";
import { FileList, MicButton, UploadList, VoiceRecorder, canRecord, useUploads } from "./attachments";
import { NewConversation } from "./new-conversation";
import { Pins } from "./pins";
import { PollCard, PollDialog } from "./poll";
import { ScheduleDialog, ScheduledBar, useScheduled } from "./scheduled";
import { AnnounceStatus, confirmAnnouncement } from "./announce";
import { ReportInfo } from "./report-card";
import { useMessages } from "./use-messages";
import { EmojiButton } from "@/components/emoji";
import { t } from "@/lib/i18n";

const EMOJI = ["👍", "❤️", "😂", "🎉", "👀", "✅"];
const Body = ({ body }: { body: string }) => <>{messageParts(body).map((p, i) => p.type === "text" ? <Fragment key={i}>{p.value}</Fragment> : p.type === "mention" ? <span key={i} className="rounded bg-tint px-1 font-medium text-link">@{p.value}</span> : <a key={i} href={p.value} target="_blank" rel="noopener noreferrer nofollow" className="break-all text-link underline">{p.value}</a>)}</>;

export function Conversation({ id, draft = "" }: { id: string; /** Texte déjà posé dans le champ de saisie. */ draft?: string }) {
  const { me, volet } = useApp(), to = useChatPath(), { data: convs, mutate } = useConversations(), { data: people = [] } = usePeople(), router = useRouter();
  const conv = convs?.find((c) => c.id === id), msgs = useMessages(id);
  const [reply, setReply] = useState<MessageDto | null>(null), [info, setInfo] = useState(false), [grouping, setGrouping] = useState(false), [error, setError] = useState(""), [again, setAgain] = useState(draft);
  const scroller = useRef<HTMLDivElement>(null), stick = useRef(true), keep = useRef<number | null>(null);
  const last = msgs.messages.at(-1)?.seq ?? 0;

  useLayoutEffect(() => {
    const el = scroller.current; if (!el) return;
    if (keep.current !== null) { el.scrollTop = el.scrollHeight - keep.current; keep.current = null; } else if (stick.current) el.scrollTop = el.scrollHeight;
  }, [msgs.messages.length, msgs.drafts.length, msgs.ready]);
  useEffect(() => {
    if (!last || !conv?.joined || !conv.unread) return;
    const read = () => { if (document.visibilityState === "visible") void api(`/conversations/${id}/read`, "POST", { seq: last }).then(() => mutate(), () => {}); };
    read(); document.addEventListener("visibilitychange", read); return () => document.removeEventListener("visibilitychange", read);
  }, [last, id, conv?.joined, conv?.unread, mutate]);

  if (convs && !conv) return <div className="grid flex-1 place-items-center"><Empty icon={MessageCircle} title={t("Conversation introuvable")}>{t("Elle n'existe pas ou vous n'y avez plus accès.")}</Empty></div>;
  const act = async (fn: () => Promise<unknown>) => { setError(""); try { await fn(); await msgs.pull(); await mutate(); } catch (e) { setError(errorText(e)); } };
  const call = (audioOnly: boolean) => {
    // Dans le volet, l'appel s'ouvre à côté ; l'onglet est créé pendant le clic, sinon le navigateur le bloque.
    const tab = volet ? window.open("", "_blank") : null; if (tab) tab.opener = null;
    return act(async () => { try { const { meeting } = await api<{ meeting: MeetingDto }>("/meetings", "POST", { kind: "CALL", conversationId: id, audioOnly }), url = `/r/${meeting.code}`; if (tab) tab.location.replace(`${location.origin}${url}`); else router.push(url); } catch (e) { tab?.close(); throw e; } });
  };
  const members = conv ? conv.memberIds.map((m) => people.find((p) => p.id === m)).filter((p): p is Person => !!p) : [];
  const other = conv?.kind === "DM" ? members.find((m) => m.id !== me.membershipId) ?? members[0] : undefined;

  return (<>
    <section className="flex min-w-0 flex-1 flex-col bg-surface" aria-label={conv?.name}>
      <header className="flex h-[72px] shrink-0 items-center gap-2 border-b border-line px-3 md:px-6">
        <Link href={to.list} className={cn("icon-btn", !volet && "md:hidden")} aria-label={t("Retour aux conversations")}><ArrowLeft className="h-5 w-5" /></Link>
        {other && <Avatar name={other.name} id={other.id} presence={other.presence} size={40} />}{conv?.kind === "GROUP" && <GroupIcon />}
        <div className="min-w-0 flex-1"><h1 className="flex items-center gap-1.5 truncate font-display text-lg font-bold">{conv?.kind === "CHANNEL" && (conv.visibility === "PRIVATE" ? <Lock className="h-4 w-4 shrink-0" /> : <Hash className="h-5 w-5 shrink-0" />)}<span className="truncate">{conv?.name}</span></h1>
          <p className="truncate text-xs text-ink-muted">{conv && conv.kind !== "DM" ? <>{members.length}{" "}{t("membre")}{members.length > 1 ? "s" : ""}{conv.topic && ` · ${conv.topic}`}</> : other?.title}</p></div>
        {conv?.joined && <><button className="icon-btn border border-line" onClick={() => call(true)} aria-label={t("Appel audio")} title={t("Appel audio")}><Phone className="h-5 w-5" /></button><button className="icon-btn border border-line" onClick={() => call(false)} aria-label={t("Appel vidéo")} title={t("Appel vidéo")}><Video className="h-5 w-5" /></button></>}
        {other && other.id !== me.membershipId && people.length > 2 && <button className="icon-btn" onClick={() => setGrouping(true)} aria-label={t`Créer un groupe avec ${other.name}`} title={t("Créer un groupe")}><UserPlus className="h-5 w-5" /></button>}
        {conv && conv.kind !== "DM" && <button className="icon-btn" onClick={() => setInfo(!info)} aria-pressed={info} aria-label={conv.kind === "GROUP" ? t("Membres du groupe") : t("Membres du canal")}><Info className="h-5 w-5" /></button>}
      </header>
      {conv && <Pins id={id} mark={msgs.messages.filter((m) => m.pinned).map((m) => m.id).join()} joined={conv.joined} act={act} />}
      <div ref={scroller} onScroll={(e) => { const el = e.currentTarget; stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80; }} className="min-h-0 flex-1 overflow-y-auto px-3 py-4 md:px-6" aria-live="polite">
        {msgs.hasMore && <div className="pb-4 text-center"><button className="btn-soft py-1.5 text-xs" onClick={() => { keep.current = scroller.current!.scrollHeight - scroller.current!.scrollTop; stick.current = false; void act(msgs.older); }}>{t("Voir les messages précédents")}</button></div>}
        {msgs.ready && !msgs.messages.length && !msgs.drafts.length && <Empty icon={MessageCircle} title={t("Lancez la conversation")}>{t("Le premier message donne le ton.")}</Empty>}
        {msgs.messages.map((m, i) => { const prev = msgs.messages[i - 1], newDay = !prev || dayLabel(prev.createdAt) !== dayLabel(m.createdAt); return (
          <Fragment key={m.id}>
            {newDay && <div className="my-4 flex items-center gap-3 text-xs text-ink-muted"><span className="h-px flex-1 bg-line" /><span className="rounded-full bg-surface-muted px-3 py-1 font-medium">{dayLabel(m.createdAt)}</span><span className="h-px flex-1 bg-line" /></div>}
            <Row m={m} me={me.membershipId} people={people} canModerate={conv?.kind === "CHANNEL" && conv.canManage} joined={!!conv?.joined} grouped={!newDay && !m.replyTo && !m.announce && !m.report && prev?.senderId === m.senderId && Date.parse(m.createdAt) - Date.parse(prev.createdAt) < 5 * 60_000} onReply={() => setReply(m)} act={act} />
          </Fragment>); })}
        {msgs.drafts.map((d) => <div key={d.clientId} className="ml-[52px] mt-1">{d.body && <p className="inline-block max-w-[min(100%,680px)] whitespace-pre-wrap break-words rounded-2xl bg-surface-muted px-4 py-2.5 text-[15px] opacity-70"><Body body={d.body} /></p>}{!!d.files?.length && <p className="text-sm text-ink-muted">{d.files.map((f) => f.name).join(", ")}</p>}
          <p className="mt-0.5 flex items-center gap-2 text-xs text-ink-muted">{d.error ? <><span className="text-red-700 dark:text-red-300">{d.error}</span><button className="font-semibold text-link" onClick={() => msgs.retry(d.clientId)}>{t("Réessayer")}</button><button className="font-semibold" onClick={() => msgs.discard(d.clientId)}>{t("Supprimer")}</button></> : <><Clock className="h-3 w-3" />{t("En attente d'envoi")}</>}</p></div>)}
      </div>
      <div className="shrink-0 border-t border-line p-3 md:px-6 md:py-4" style={{ paddingBottom: "max(.75rem, env(safe-area-inset-bottom))" }}>
        <div className="space-y-2">{msgs.error && <p role="status" className="text-xs text-amber-700 dark:text-amber-300">{msgs.error}</p>}<ErrorNote>{error}</ErrorNote>{conv?.joined && <ScheduledBar id={id} act={act} onEdit={setAgain} />}
          {conv && !conv.joined ? <button className="btn-primary w-full" onClick={() => act(() => api(`/conversations/${id}/members`, "POST", {}))}>{t("Rejoindre #")}{conv.name}</button>
            : <Composer key={id} members={members.filter((m) => m.id !== me.membershipId)} mentions={!!conv && conv.kind !== "DM"} reply={reply} onCancelReply={() => setReply(null)} conversationId={id} again={again} onAgain={() => setAgain("")} onPosted={() => { stick.current = true; void act(async () => {}); }} filesEnabled={me.filesEnabled} canAnnounce={!!conv?.canAnnounce} onSend={(b, f, n) => { stick.current = true; msgs.send(b, reply?.id, f, n); setReply(null); }} />}</div>
      </div>
    </section>
    {grouping && other && <NewConversation start={[other.id]} onClose={() => setGrouping(false)} />}
    {info && conv && <ChannelInfo conv={conv} members={members} people={people} me={me.membershipId} act={act} onClose={() => setInfo(false)} onLeft={() => router.push(to.list)} />}
  </>);
}

function Row({ m, me, people, canModerate, joined, grouped, onReply, act }: { m: MessageDto; me: string; people: Person[]; canModerate: boolean; joined: boolean; grouped: boolean; onReply: () => void; act: (fn: () => Promise<unknown>) => Promise<void> }) {
  const { volet } = useApp(), [editing, setEditing] = useState<string | null>(null), [picker, setPicker] = useState(false), [open, setOpen] = useState(false), [confirm, setConfirm] = useState(false);
  const own = m.senderId === me, names = (ids: string[]) => ids.map((i) => (i === me ? t("Vous") : people.find((p) => p.id === i)?.name ?? t("Ancien membre"))).join(", ");
  const tool = "grid h-8 w-8 place-items-center rounded-md text-ink-muted hover:bg-surface-muted hover:text-ink";
  return (
    <article className={cn("group relative flex gap-3", grouped ? "mt-1" : "mt-4")} onClick={() => setOpen((o) => !o)} data-testid="message">
      <div className="w-10 shrink-0">{!grouped && <Avatar name={m.senderName} id={m.senderId} />}</div>
      <div className="min-w-0 flex-1">
        {!grouped && <p className="mb-1 text-sm"><b className="font-semibold">{m.senderName}</b><time className="ml-2 text-xs text-ink-muted" dateTime={m.createdAt}>{time(m.createdAt)}</time></p>}
        {m.pinned && <p className="mb-1 flex items-center gap-1 text-xs text-ink-muted"><Pin className="h-3 w-3" />{t("Épinglé")}</p>}
        {m.announce && <p className="mb-1.5 flex w-fit items-center gap-1.5 rounded-full bg-amber-500/15 px-2.5 py-1 text-xs font-semibold text-amber-800 dark:text-amber-200"><Megaphone className="h-3.5 w-3.5" />{t("Annonce")}</p>}
        {m.report && <ReportInfo r={m.report} sentAt={m.createdAt} />}
        {m.replyTo && <p className="mb-1 truncate border-l-2 border-brand-400 pl-2 text-xs text-ink-muted"><b className="font-semibold">{m.replyTo.name}</b> {m.replyTo.excerpt}</p>}
        {m.deleted ? <p className="text-sm italic text-ink-muted">{t("Message supprimé")}</p>
          : m.call ? <div className="inline-flex items-center gap-3 rounded-2xl border border-line px-4 py-3">{m.call.audioOnly ? <Phone className="h-5 w-5 text-link" /> : <Video className="h-5 w-5 text-link" />}<span className="text-sm font-semibold">{t(m.body)}<span className="block text-xs font-normal text-ink-muted">{m.call.live ? t("En cours") : t("Terminé")}</span></span>{m.call.live && <a className="btn-primary px-3 py-2" href={`/r/${m.call.code}`} target={volet ? "_blank" : undefined}>{t("Rejoindre")}</a>}</div>
          : editing !== null ? <form className="flex max-w-[680px] gap-2" onClick={(e) => e.stopPropagation()} onSubmit={(e) => { e.preventDefault(); void act(() => api(`/messages/${m.id}`, "PATCH", { body: editing })).then(() => setEditing(null)); }}><textarea className="field" rows={2} autoFocus value={editing} onChange={(e) => setEditing(e.target.value)} aria-label={t("Modifier le message")} /><button className="icon-btn" aria-label={t("Enregistrer")}><Check className="h-5 w-5" /></button><button type="button" className="icon-btn" onClick={() => setEditing(null)} aria-label={t("Annuler")}><X className="h-5 w-5" /></button></form>
          : m.poll ? <PollCard m={m} canVote={joined} canClose={own || canModerate} names={names} act={act} />
          : m.body && <p className="inline-block max-w-[min(100%,680px)] whitespace-pre-wrap break-words rounded-2xl bg-surface-muted px-4 py-2.5 text-[15px] leading-relaxed"><Body body={m.body} />{m.edited && <span className="ml-1 text-xs text-ink-muted">{t("(modifié)")}</span>}</p>}
        <FileList files={m.files} onHeard={m.announce && !own && joined && !m.announce.mine ? () => void act(() => confirmAnnouncement(m.id)) : undefined} />
        {m.announce && <AnnounceStatus m={m} own={own} joined={joined} names={names} act={act} />}
        {m.reactions.length > 0 && <div className="mt-1 flex flex-wrap gap-1">{m.reactions.map((r) => <button key={r.emoji} title={names(r.by)} aria-label={`${r.emoji} ${r.by.length} : ${names(r.by)}`} aria-pressed={r.by.includes(me)} onClick={(e) => { e.stopPropagation(); void act(() => api(`/messages/${m.id}/reactions`, "POST", { emoji: r.emoji })); }} className={cn("rounded-full border px-2 py-0.5 text-xs", r.by.includes(me) ? "border-brand-400 bg-tint" : "border-line")}>{r.emoji} {r.by.length}</button>)}</div>}
      </div>
      {!m.deleted && joined && editing === null && (
        <div onClick={(e) => e.stopPropagation()} className={cn("absolute -top-3 right-0 z-10 flex rounded-lg border border-line bg-surface p-0.5 shadow-sm transition", open || picker ? "opacity-100" : "pointer-events-none opacity-0 focus-within:pointer-events-auto focus-within:opacity-100 md:group-hover:pointer-events-auto md:group-hover:opacity-100")}>
          {picker ? EMOJI.map((e) => <button key={e} className={tool} aria-label={t`Réagir ${e}`} onClick={() => { setPicker(false); setOpen(false); void act(() => api(`/messages/${m.id}/reactions`, "POST", { emoji: e })); }}>{e}</button>) : <>
            <button className={tool} aria-label={t("Réagir")} onClick={() => setPicker(true)}><SmilePlus className="h-4 w-4" /></button><button className={tool} aria-label={t("Répondre")} onClick={() => { onReply(); setOpen(false); }}><CornerUpLeft className="h-4 w-4" /></button>
            <button className={tool} aria-label={m.pinned ? t("Détacher") : t("Épingler")} title={m.pinned ? t("Détacher") : t("Épingler")} onClick={() => { setOpen(false); void act(() => api(`/messages/${m.id}/pin`, "POST", { pinned: !m.pinned })); }}>{m.pinned ? <PinOff className="h-4 w-4" /> : <Pin className="h-4 w-4" />}</button>
            {own && m.kind === "TEXT" && m.body && <button className={tool} aria-label={t("Modifier")} onClick={() => setEditing(m.body)}><Pencil className="h-4 w-4" /></button>}{(own || canModerate) && !m.call && <button className={tool} aria-label={t("Supprimer")} onClick={() => setConfirm(true)}><Trash2 className="h-4 w-4" /></button>}</>}
        </div>
      )}
      {confirm && <div onClick={(e) => e.stopPropagation()}><Modal title={t("Supprimer ce message ?")} onClose={() => setConfirm(false)}><p className="mb-4 text-sm text-ink-muted">{t("Il disparaîtra pour tout le monde.")}</p><div className="flex justify-end gap-2"><button className="btn-soft" onClick={() => setConfirm(false)}>{t("Annuler")}</button><button className="btn-danger" onClick={() => { setConfirm(false); void act(() => api(`/messages/${m.id}`, "DELETE")); }}>{t("Supprimer")}</button></div></Modal></div>}
    </article>
  );
}

function Composer({ conversationId, again, onAgain, onPosted, filesEnabled, members, mentions, reply, canAnnounce, onCancelReply, onSend }: { conversationId: string; /** Message programmé repris pour être modifié. */ again: string; onAgain: () => void; onPosted: () => void; filesEnabled: boolean; members: Person[]; mentions: boolean; reply: MessageDto | null; onCancelReply: () => void; canAnnounce: boolean; onSend: (b: string, files: FileDto[], announce: boolean) => void }) {
  const uploads = useUploads(conversationId), picker = useRef<HTMLInputElement>(null), [over, setOver] = useState(false), ready = uploads.list.some((u) => u.file), [voice, setVoice] = useState<"" | "recording" | "sending">(""), [mic, setMic] = useState(false), [announce, setAnnounce] = useState(false);
  useEffect(() => setMic(canRecord()), []);
  // Le vocal part seul dès que son envoi est terminé ; en cas d'échec, « réessayer » le relance.
  useEffect(() => { if (voice === "sending" && ready && !uploads.busy) { onSend("", uploads.take(), announce); setAnnounce(false); setVoice(""); } else if (voice === "sending" && !uploads.list.length) setVoice(""); });
  const [v, setV] = useState(""), [at, setAt] = useState<string | null>(null), box = useRef<HTMLTextAreaElement>(null), picked = useRef(new Map<string, string>()), [menu, setMenu] = useState(false), [dialog, setDialog] = useState<"poll" | "later" | null>(null), planned = useScheduled(conversationId);
  useEffect(() => { if (again) { setV(again); onAgain(); box.current?.focus(); } }, [again, onAgain]);
  useEffect(() => { if (!menu) return; const off = (e: Event) => { if (!(e instanceof KeyboardEvent) || e.key === "Escape") setMenu(false); }; document.addEventListener("click", off); document.addEventListener("keydown", off); return () => { document.removeEventListener("click", off); document.removeEventListener("keydown", off); }; }, [menu]);
  useEffect(() => { if (reply) box.current?.focus(); }, [reply]);
  useLayoutEffect(() => { const b = box.current; if (b) { b.style.height = "auto"; b.style.height = `${Math.min(b.scrollHeight, 160)}px`; } }, [v]);
  const options = at === null ? [] : members.filter((m) => m.name.toLowerCase().includes(at.toLowerCase())).slice(0, 5);
  const change = (s: string, pos: number) => { setV(s); setAt(mentions ? /(?:^|\s)@([\p{L}' -]{0,30})$/u.exec(s.slice(0, pos))?.[1] ?? null : null); };
  const pick = (p: Person) => { const b = box.current!, pos = b.selectionStart, head = v.slice(0, pos).replace(/@[^@]*$/, `@${p.name} `); picked.current.set(p.name, p.id); setV(head + v.slice(pos)); setAt(null); b.focus(); };
  // Noms les plus longs d'abord : « Awa Koné » avant « Awa ».
  const text = () => [...picked.current].sort((a, b) => b[0].length - a[0].length).reduce((s, [name, id]) => s.replaceAll(`@${name}`, `@[${name}](${id})`), v.trim());
  const clear = () => { setV(""); setAt(null); picked.current.clear(); };
  const send = () => { const body = text(); if (uploads.busy || (!body && !ready)) return; onSend(body, uploads.take(), announce); setAnnounce(false); clear(); };
  const item = "flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm hover:bg-surface-muted disabled:opacity-40";
  return (
    <div className={cn("relative rounded-lg", over && "ring-2 ring-brand-500")} onDragOver={(e) => { if (filesEnabled && e.dataTransfer.types.includes("Files")) { e.preventDefault(); setOver(true); } }} onDragLeave={() => setOver(false)} onDrop={(e) => { setOver(false); if (filesEnabled && e.dataTransfer.files.length) { e.preventDefault(); uploads.add(e.dataTransfer.files); } }}>
      {options.length > 0 && <ul className="absolute bottom-full left-0 z-20 mb-2 w-64 rounded-xl border border-line bg-surface p-1 shadow-xl">{options.map((p) => <li key={p.id}><button type="button" className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-surface-muted" onClick={() => pick(p)}><Avatar name={p.name} id={p.id} size={26} />{p.name}</button></li>)}</ul>}
      {reply && <div className="mb-2 flex items-center gap-2 rounded-lg bg-surface-muted px-3 py-1.5 text-xs"><CornerUpLeft className="h-3.5 w-3.5 shrink-0" /><span className="flex-1 truncate">{t("Réponse à")}{" "}<b>{reply.senderName}</b> : {plainText(reply.body) || reply.files[0]?.name}</span><button onClick={onCancelReply} aria-label={t("Annuler la réponse")}><X className="h-4 w-4" /></button></div>}
      {announce && <div className="mb-2 flex items-center gap-2 rounded-lg bg-amber-500/15 px-3 py-2 text-xs text-amber-900 dark:text-amber-100"><Megaphone className="h-4 w-4 shrink-0" /><span className="flex-1"><b>{t("Annonce")}</b>{" · "}{t("chaque membre devra confirmer. Écrivez ou enregistrez un vocal.")}</span><button type="button" onClick={() => setAnnounce(false)} aria-label={t("Annuler l'annonce")}><X className="h-4 w-4" /></button></div>}
      <UploadList uploads={uploads} />
      {dialog === "poll" && <PollDialog conversationId={conversationId} onClose={() => setDialog(null)} onDone={onPosted} />}{dialog === "later" && <ScheduleDialog conversationId={conversationId} text={text()} onClose={() => setDialog(null)} onDone={() => { clear(); void planned.mutate(); }} />}
      {voice === "recording" ? <VoiceRecorder onCancel={() => setVoice("")} onDone={(f) => { uploads.add([f]); setVoice("sending"); }} /> : <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); send(); }}>
        {filesEnabled && <><input ref={picker} type="file" multiple hidden aria-label={t("Fichiers à joindre")} onChange={(e) => { uploads.add(e.target.files ?? []); e.target.value = ""; }} /></>}
        <div className="relative shrink-0"><button type="button" className="icon-btn h-[46px] w-11" onClick={() => setMenu(!menu)} aria-expanded={menu} aria-label={t("Ajouter au message")} title={t("Ajouter au message")}><Plus className="h-6 w-6" /></button>
          {menu && <div className="absolute bottom-full left-0 z-20 mb-2 w-60 rounded-xl border border-line bg-surface p-1 shadow-xl">
            {filesEnabled && <button type="button" className={item} onClick={() => picker.current?.click()} disabled={uploads.list.length >= FILES_PER_MESSAGE}><Paperclip className="h-5 w-5 text-link" />{t("Joindre un fichier")}</button>}
            {canAnnounce && <button type="button" className={item} onClick={() => { setAnnounce(true); box.current?.focus(); }}><Megaphone className="h-5 w-5 text-link" />{t("Faire une annonce")}</button>}
            <button type="button" className={item} onClick={() => setDialog("poll")}><BarChart3 className="h-5 w-5 text-link" />{t("Créer un sondage")}</button>
            <button type="button" className={item} onClick={() => setDialog("later")}><Clock className="h-5 w-5 text-link" />{t("Programmer l'envoi")}</button>
          </div>}</div>
        <div className="relative min-w-0 flex-1"><textarea ref={box} rows={1} value={v} maxLength={8000} onChange={(e) => change(e.target.value, e.target.selectionStart)} placeholder={t("Écrire un message…")} aria-label={t("Écrire un message")} className="field block max-h-40 resize-none py-3 pr-11" onPaste={(e) => { if (filesEnabled && e.clipboardData.files.length) { e.preventDefault(); uploads.add(e.clipboardData.files); } }}
          onKeyDown={(e) => { if (e.key === "Escape") setAt(null); if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && matchMedia("(pointer: fine)").matches) { e.preventDefault(); if (options[0] && at) pick(options[0]); else send(); } }} /><EmojiButton box={box} value={v} max={8000} onChange={setV} /></div>
        {filesEnabled && mic && !v.trim() && !uploads.list.length ? <MicButton onClick={() => setVoice("recording")} /> : <button className="btn-primary h-[46px] w-14 shrink-0 p-0" disabled={uploads.busy || (!v.trim() && !ready)} aria-label={t("Envoyer")}><SendHorizontal className="h-5 w-5" /></button>}
      </form>}
    </div>
  );
}

function ChannelInfo({ conv, members, people, me, act, onClose, onLeft }: { conv: ConversationDto; members: Person[]; people: Person[]; me: string; act: (fn: () => Promise<unknown>) => Promise<void>; onClose: () => void; onLeft: () => void }) {
  const group = conv.kind === "GROUP", [adding, setAdding] = useState(false), [name, setName] = useState(conv.customName ?? ""), rest = people.filter((p) => !conv.memberIds.includes(p.id));
  return (
    <aside className="fixed inset-y-0 right-0 z-30 flex w-[min(100vw,320px)] flex-col border-l border-line bg-surface shadow-xl xl:static xl:z-0 xl:shadow-none" aria-label={group ? t("Membres du groupe") : t("Membres du canal")}>
      <div className="flex h-[72px] shrink-0 items-center gap-2 border-b border-line px-5 font-semibold"><Users className="h-5 w-5" /><span className="flex-1">{t("Membres (")}{members.length})</span><button className="icon-btn" onClick={onClose} aria-label={t("Fermer")}><X className="h-5 w-5" /></button></div>
      {group && <form className="flex items-end gap-2 border-b border-line p-4" onSubmit={(e) => { e.preventDefault(); void act(() => api(`/conversations/${conv.id}`, "PATCH", { name })); }}><label className="min-w-0 flex-1 text-xs font-medium">{t("Nom du groupe")}<input className="field mt-1" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder={t("Facultatif")} /></label><button className="icon-btn border border-line" disabled={name.trim() === (conv.customName ?? "")} aria-label={t("Enregistrer le nom")}><Check className="h-5 w-5" /></button></form>}
      <ul className="min-h-0 flex-1 space-y-1 overflow-y-auto p-3">{members.map((p) => <li key={p.id} className="flex items-center gap-3 rounded-lg px-2 py-2 text-sm"><Avatar name={p.name} id={p.id} presence={p.presence} /><span className="min-w-0 flex-1"><b className="block truncate font-semibold">{p.name}</b><span className="block truncate text-xs text-ink-muted">{p.title ?? t("Membre")}</span></span>{conv.canManage && p.id !== me && <button className="icon-btn h-8 w-8" aria-label={t`Retirer ${p.name}`} onClick={() => act(() => api(`/conversations/${conv.id}/members?memberId=${p.id}`, "DELETE"))}><X className="h-4 w-4" /></button>}</li>)}</ul>
      {conv.joined && <div className="space-y-2 border-t border-line p-4">{rest.length > 0 && <button className="btn-soft w-full" onClick={() => setAdding(true)}><UserPlus className="h-4 w-4" />{t("Ajouter")}</button>}<button className="btn w-full text-red-700 hover:bg-red-500/10 dark:text-red-300" onClick={() => act(() => api(`/conversations/${conv.id}/members`, "DELETE")).then(() => { onClose(); if (conv.visibility === "PRIVATE") onLeft(); })}><LogOut className="h-4 w-4" />{group ? t("Quitter le groupe") : t("Quitter le canal")}</button></div>}
      {adding && <Modal title={group ? t("Ajouter au groupe") : t`Ajouter à #${conv.name}`} onClose={() => setAdding(false)}>{group && <p className="mb-3 text-xs text-ink-muted">{t("La personne ajoutée verra aussi les anciens messages du groupe.")}</p>}<div className="space-y-1">{rest.map((p) => <button key={p.id} className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left text-sm hover:bg-surface-muted" onClick={() => act(() => api(`/conversations/${conv.id}/members`, "POST", { memberId: p.id }))}><Avatar name={p.name} id={p.id} size={34} /><span className="flex-1 font-medium">{p.name}</span><UserPlus className="h-4 w-4 text-link" /></button>)}{!rest.length && <p className="text-sm text-ink-muted">{t("Tout le monde est déjà là.")}</p>}</div></Modal>}
    </aside>
  );
}

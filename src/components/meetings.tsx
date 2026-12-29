"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import useSWR from "swr";
import { CalendarDays, CalendarPlus, Check, ClipboardCheck, Download, FileText, Link2, ListTodo, MessageCircle, Pencil, Repeat, Users, Video, X } from "lucide-react";
import { GroupIcon, Avatar, Badge, Empty, ErrorNote, Field, Modal } from "@/components/ui";
import { useApp, useConversations, useDailies, useMeetings, usePeople, useTeams } from "@/components/shell/context";
import { ActionRow } from "@/components/daily";
import { REPEAT_MAX } from "@/domain/calendar";
import { api, get, message } from "@/lib/api";
import { cn } from "@/lib/cn";
import { WhatsApp } from "@/components/share";
import { dayLabel, localInput, range, time } from "@/lib/format";
import { peerId, type ActionDto, type MeetingDto, type RoomMessage } from "@/lib/types";
import { t } from "@/lib/i18n";
import { PendingAnnouncements } from "@/components/messages/announce";

export function useInstant() {
  const router = useRouter(), [error, setError] = useState("");
  return { error, start: async () => { try { const { meeting } = await api<{ meeting: MeetingDto }>("/meetings", "POST", { kind: "INSTANT" }); router.push(`/r/${meeting.code}`); } catch (e) { setError(message(e)); } } };
}
export function JoinDialog({ onClose }: { onClose: () => void }) {
  const router = useRouter(), [v, setV] = useState(""), [error, setError] = useState("");
  return <Modal title={t("Rejoindre une réunion")} onClose={onClose}><form className="space-y-4" onSubmit={(e) => { e.preventDefault(); const code = /(?:\/r\/|^)([\w-]{22})\s*$/.exec(v.trim())?.[1]; if (code) router.push(`/r/${code}`); else setError(t("Collez le lien complet de la réunion.")); }}><Field label={t("Lien de la réunion")}><input className="field" value={v} onChange={(e) => setV(e.target.value)} placeholder="https://…/r/…" autoFocus required /></Field><ErrorNote>{error}</ErrorNote><button className="btn-primary w-full">{t("Rejoindre")}</button></form></Modal>;
}

export function MeetingCard({ m, onChange, full }: { m: MeetingDto; onChange: () => void; full?: boolean }) {
  const [copied, setCopied] = useState(false), [cancel, setCancel] = useState(false), [edit, setEdit] = useState(false), [talk, setTalk] = useState(false), [error, setError] = useState("");
  const live = m.state === "LIVE", past = m.state === "ENDED" || m.state === "CANCELED";
  const act = async (fn: () => Promise<unknown>) => { setError(""); try { await fn(); onChange(); } catch (e) { setError(message(e)); } };
  return (
    <article className="card relative overflow-hidden p-4 pl-5"><span className={cn("absolute inset-y-0 left-0 w-1", live ? "bg-accent-500" : past ? "bg-line" : "bg-brand-500")} />
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-tint text-link">{m.kind === "SCHEDULED" ? <CalendarDays className="h-5 w-5" /> : <Video className="h-5 w-5" />}</span>
        <div className="min-w-0 flex-1 basis-48"><h3 className="truncate font-semibold">{m.title}</h3><p className="text-sm text-ink-muted">{range(m.startAt, m.durationMin)}{m.series && <Repeat className="ml-1.5 inline h-3.5 w-3.5" aria-label={t("Réunion répétée")} />}{live && <span className="ml-2 font-semibold text-accent-600 dark:text-accent-400">{t("En cours")}</span>}{m.state === "CANCELED" && <span className="ml-2 font-semibold">{t("Annulée")}</span>}</p>{full && <p className="mt-0.5 text-xs text-ink-muted">{t("Organisée par")}{" "}{m.isHost ? "vous" : m.hostName}</p>}</div>
        {!past && <a className={live || !full ? "btn-primary px-3 py-2" : "btn-soft px-3 py-2"} href={`/r/${m.code}`}>{m.isHost && !live ? t("Démarrer") : t("Rejoindre")}</a>}
      </div>
      {full && m.recordings > 0 && <Link className="btn-soft mt-3 px-2.5 py-1.5 text-xs" href={`/reunions/${m.id}`}><FileText className="h-3.5 w-3.5" />{t("Enregistrement et compte rendu")}</Link>}
      {full && past && m.messages > 0 && <button className="btn-soft mt-3 mr-2 px-2.5 py-1.5 text-xs" onClick={() => setTalk(true)}><MessageCircle className="h-3.5 w-3.5" />{t("Discussion")} ({m.messages})</button>}
      {talk && <ChatLog m={m} onClose={() => setTalk(false)} />}
      {full && !past && <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-line pt-3 text-sm">
        {m.myResponse && <div className="flex gap-1" role="group" aria-label={t("Votre réponse")}>{([["ACCEPTED", t("Je viens")], ["TENTATIVE", t("Peut-être")], ["DECLINED", t("Non")]] as const).map(([v, l]) => <button key={v} aria-pressed={m.myResponse === v} onClick={() => act(() => api(`/meetings/${m.id}/rsvp`, "POST", { response: v }))} className={cn("rounded-lg border px-2.5 py-1.5 text-xs font-medium", m.myResponse === v ? "border-brand-400 bg-tint text-link" : "border-line hover:bg-surface-muted")}>{l}</button>)}</div>}
        <button className="btn-soft px-2.5 py-1.5 text-xs" onClick={() => act(async () => { await navigator.clipboard.writeText(m.url); setCopied(true); setTimeout(() => setCopied(false), 2000); })}>{copied ? <Check className="h-3.5 w-3.5" /> : <Link2 className="h-3.5 w-3.5" />}{copied ? t("Copié") : t("Copier le lien")}</button>
        <WhatsApp url={m.url} text={t`Réunion Jigi : ${m.title}, ${range(m.startAt, m.durationMin)}`} />
        {m.kind === "SCHEDULED" && <a className="btn-soft px-2.5 py-1.5 text-xs" href={`/api/v1/meetings/${m.id}/ics`}><Download className="h-3.5 w-3.5" />{t("Agenda")}</a>}
        {m.isHost && m.state === "SCHEDULED" && <button className="btn-soft px-2.5 py-1.5 text-xs" onClick={() => setEdit(true)}><Pencil className="h-3.5 w-3.5" />{t("Modifier")}</button>}
        {m.isHost && m.state === "SCHEDULED" && <button className="btn px-2.5 py-1.5 text-xs text-red-700 hover:bg-red-500/10 dark:text-red-300" onClick={() => setCancel(true)}><X className="h-3.5 w-3.5" />{t("Annuler")}</button>}
        {m.invitees.length > 0 && <span className="ml-auto flex -space-x-2">{m.invitees.slice(0, 5).map((i) => <span key={i.id} title={`${i.name} : ${t({ ACCEPTED: "vient", DECLINED: "ne vient pas", TENTATIVE: "peut-être", PENDING: "sans réponse" }[i.response])}`} className={cn("rounded-full ring-2 ring-surface", i.response === "DECLINED" && "opacity-40")}><Avatar name={i.name} id={i.id} size={26} /></span>)}</span>}
      </div>}
      <ErrorNote>{error}</ErrorNote>
      {edit && <EditDialog m={m} onClose={() => setEdit(false)} onDone={onChange} />}
      {cancel && <Modal title={t("Annuler cette réunion ?")} onClose={() => setCancel(false)}><p className="mb-4 text-sm text-ink-muted">{t("Le lien ne fonctionnera plus et les participants seront prévenus.")}</p><div className="flex flex-wrap justify-end gap-2"><button className="btn-soft" onClick={() => setCancel(false)}>{t("Garder")}</button><button className="btn-danger" onClick={() => { setCancel(false); void act(() => api(`/meetings/${m.id}`, "DELETE")); }}>{m.series ? t("Annuler cette date") : t("Annuler la réunion")}</button>{m.series && <button className="btn-danger" onClick={() => { setCancel(false); void act(() => api(`/meetings/${m.id}?suivantes`, "DELETE")); }}>{t("Celle-ci et les suivantes")}</button>}</div></Modal>}
    </article>
  );
}

/** Discussion écrite pendant la réunion, relue après coup. */
function ChatLog({ m, onClose }: { m: MeetingDto; onClose: () => void }) {
  const { data, error } = useSWR<RoomMessage[]>(`/meetings/${m.id}/messages`, get);
  return <Modal title={t`Discussion · ${m.title}`} onClose={onClose}><ul className="space-y-3 text-sm">{data?.map((c) => <li key={c.id}><p className="text-xs text-ink-muted"><b className="text-ink">{c.own ? t("Vous") : c.name}</b> · {time(c.at)}</p><p className="whitespace-pre-wrap break-words">{c.text}</p></li>)}</ul><ErrorNote>{error && message(error)}</ErrorNote></Modal>;
}

const DURATIONS = [15, 30, 45, 60, 90, 120];
const Duration = ({ value }: { value: number }) => <Field label={t("Durée")}><select name="duration" className="field" defaultValue={value}>{[...new Set([...DURATIONS, value])].sort((a, b) => a - b).map((d) => <option key={d} value={d}>{d < 60 ? t`${d} min` : `${Math.floor(d / 60)} h${d % 60 ? ` ${d % 60}` : ""}`}</option>)}</select></Field>;
function EditDialog({ m, onClose, onDone }: { m: MeetingDto; onClose: () => void; onDone: () => void }) {
  const [error, setError] = useState(""), [busy, setBusy] = useState(false), start = localInput(new Date(m.startAt));
  return (
    <Modal title={t("Modifier la réunion")} onClose={onClose}><form className="space-y-4" onSubmit={async (e) => {
      e.preventDefault(); setBusy(true); setError(""); const f = new FormData(e.currentTarget), s = (k: string) => String(f.get(k) ?? "");
      try { await api(`/meetings/${m.id}`, "PATCH", { title: s("title"), description: s("description"), durationMin: Number(s("duration")), ...(s("start") === start ? {} : { startAt: new Date(s("start")).toISOString() }) }); onDone(); onClose(); }
      catch (err) { setError(err instanceof RangeError ? t("Date invalide.") : message(err)); setBusy(false); }
    }}>
      <Field label={t("Sujet")}><input name="title" className="field" required maxLength={120} defaultValue={m.title} /></Field>
      <div className="grid gap-3 max-sm:gap-y-4 sm:grid-cols-[3fr_2fr]"><Field label={t("Date et heure")}><input name="start" type="datetime-local" className="field" defaultValue={start} required /></Field><Duration value={m.durationMin} /></div>
      <Field label={t("Description (facultatif)")}><textarea name="description" rows={2} className="field" maxLength={2000} defaultValue={m.description ?? ""} /></Field>
      <p className="text-xs text-ink-muted">{t("Les collègues invités sont prévenus. Si la date change, ils doivent répondre à nouveau ; prévenez vous-même les invités externes.")}</p>
      <ErrorNote>{error}</ErrorNote><button className="btn-primary w-full" disabled={busy}>{t("Enregistrer")}</button>
    </form></Modal>
  );
}
export function ScheduleDialog({ onClose, onDone, day, team: initial = "" }: { onClose: () => void; onDone: () => void; day?: Date; team?: string }) {
  const { me } = useApp(), { data: people = [] } = usePeople(), { data: teams = [] } = useTeams(), [team, setTeam] = useState(initial), inTeam = new Set(teams.find((x) => x.id === team)?.members.map((m) => m.id)), [picked, setPicked] = useState<string[]>([]), [every, setEvery] = useState(""), [error, setError] = useState(""), [busy, setBusy] = useState(false), [done, setDone] = useState<{ url: string; sent: number } | null>(null);
  const soon = new Date(Date.now() + 3_600_000); soon.setMinutes(0, 0, 0);
  // Un jour à venir choisi dans l'agenda : on propose 9 h.
  const chosen = day && new Date(day.getFullYear(), day.getMonth(), day.getDate(), 9), local = localInput(chosen && chosen > soon ? chosen : soon);
  if (done) return <Modal title={t("Réunion planifiée")} onClose={onClose}><p className="mb-3 text-sm">{done.sent ? t`${done.sent} e-mail${done.sent > 1 ? "s" : ""} d'invitation envoyé${done.sent > 1 ? "s" : ""}. ` : ""}{t("Partagez ce lien avec les participants externes :")}</p><input readOnly className="field" value={done.url} onFocus={(e) => e.target.select()} aria-label={t("Lien de la réunion")} /><button className="btn-primary mt-4 w-full" onClick={onClose}>{t("Terminé")}</button></Modal>;
  return (
    <Modal title={t("Planifier une réunion")} onClose={onClose}>
      <form className="space-y-4" onSubmit={async (e) => {
        e.preventDefault(); setBusy(true); setError(""); const f = new FormData(e.currentTarget), s = (k: string) => String(f.get(k) ?? "");
        try { const r = await api<{ meeting: MeetingDto; emailsSent: number }>("/meetings", "POST", { kind: "SCHEDULED", title: s("title"), description: s("description"), startAt: new Date(s("start")).toISOString(), durationMin: Number(s("duration")), inviteeIds: picked, ...(team ? { teamId: team } : {}), ...(every ? { repeat: { every, count: Number(s("count")), timezone: Intl.DateTimeFormat().resolvedOptions().timeZone } } : {}), guestEmails: every ? [] : s("guests").split(/[\s,;]+/).filter(Boolean), lobby: f.has("lobby"), recordable: !f.has("sensitive") }); onDone(); setDone({ url: r.meeting.url, sent: r.emailsSent }); }
        catch (err) { setError(err instanceof RangeError ? t("Date invalide.") : message(err)); setBusy(false); }
      }}>
        <Field label={t("Sujet")}><input name="title" className="field" required maxLength={120} autoFocus /></Field>
        <div className="grid gap-3 max-sm:gap-y-4 sm:grid-cols-[3fr_2fr]"><Field label={t("Date et heure")}><input name="start" type="datetime-local" className="field" defaultValue={local} required /></Field><Duration value={30} /></div>
        <p className="!mt-1.5 text-xs text-ink-muted">{t("Heure de votre appareil (")}{Intl.DateTimeFormat().resolvedOptions().timeZone}).</p>
        <div className="grid gap-3 max-sm:gap-y-4 sm:grid-cols-[3fr_2fr]"><Field label={t("Répétition")}><select className="field" value={every} onChange={(e) => setEvery(e.target.value)}><option value="">{t("Une seule fois")}</option><option value="WORKDAYS">{t("Du lundi au vendredi")}</option><option value="WEEKLY">{t("Chaque semaine")}</option><option value="BIWEEKLY">{t("Toutes les deux semaines")}</option></select></Field>{every && <Field label={t("Nombre de dates")}><input name="count" type="number" className="field" min={2} max={REPEAT_MAX} defaultValue={every === "WORKDAYS" ? 20 : 12} key={every} required /></Field>}</div>
        {teams.some((x) => x.mine) && <Field label={t("Équipe conviée")}><select className="field" value={team} onChange={(e) => setTeam(e.target.value)}><option value="">{t("Aucune")}</option>{teams.filter((x) => x.mine).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></Field>}
        {people.length > 1 && <fieldset><legend className="mb-1.5 text-sm font-medium">{t("Collègues")}</legend><div className="max-h-36 overflow-y-auto rounded-lg border border-line p-2">{people.filter((p) => p.id !== me.membershipId).map((p) => <label key={p.id} className="flex items-center gap-3 rounded-md px-2 py-1.5 text-sm hover:bg-surface-muted"><input type="checkbox" className="h-4 w-4" checked={inTeam.has(p.id) || picked.includes(p.id)} disabled={inTeam.has(p.id)} onChange={(e) => setPicked(e.target.checked ? [...picked, p.id] : picked.filter((x) => x !== p.id))} />{p.name}</label>)}</div></fieldset>}
        {!every && <Field label={t("Invités externes (facultatif)")} hint={t("Adresses e-mail séparées par des virgules. Aucun compte n'est nécessaire pour eux.")}><input name="guests" className="field" /></Field>}
        <Field label={t("Description (facultatif)")}><textarea name="description" rows={2} className="field" maxLength={2000} /></Field>
        <label className="flex items-center gap-3 text-sm"><input name="lobby" type="checkbox" defaultChecked className="h-4 w-4" />{t("Salle d'attente pour les invités externes")}</label>
        {me.recordingEnabled && <label className="flex items-center gap-3 text-sm"><input name="sensitive" type="checkbox" className="h-4 w-4" />{t("Réunion sensible : interdire l'enregistrement")}</label>}
        <ErrorNote>{error}</ErrorNote><button className="btn-primary w-full" disabled={busy}>{t("Planifier")}</button>
      </form>
    </Modal>
  );
}

export function MeetingsScreen() {
  const [scope, setScope] = useState<"upcoming" | "past">("upcoming"), up = useMeetings(), past = useSWR<MeetingDto[]>(scope === "past" ? "/meetings?scope=past" : null, get), [plan, setPlan] = useState(false), [join, setJoin] = useState(false), instant = useInstant();
  const cur = scope === "upcoming" ? up : past;
  return (
    <div className="mx-auto max-w-4xl space-y-5 p-4 md:p-8">
      <div className="flex flex-wrap items-center gap-2"><h1 className="mr-auto font-display text-2xl font-bold">{t("Réunions")}</h1><button className="btn-soft" onClick={() => setJoin(true)}><Link2 className="h-4 w-4" />{t("Rejoindre")}</button><button className="btn-soft" onClick={() => setPlan(true)}><CalendarPlus className="h-4 w-4" />{t("Planifier")}</button><button className="btn-primary" onClick={instant.start}><Video className="h-4 w-4" />{t("Nouvelle réunion")}</button></div>
      <ErrorNote>{instant.error}</ErrorNote>
      <div className="flex gap-5 border-b border-line text-sm font-medium">{(["upcoming", "past"] as const).map((s) => <button key={s} aria-pressed={scope === s} onClick={() => setScope(s)} className={cn("-mb-px border-b-2 px-1 pb-2.5", scope === s ? "border-brand-500 text-link" : "border-transparent text-ink-muted")}>{s === "upcoming" ? t("À venir") : t("Passées")}</button>)}</div>
      <div className="space-y-3">{cur.data?.map((m, i, a) => <div key={m.id}>{(i === 0 || dayLabel(a[i - 1]!.startAt) !== dayLabel(m.startAt)) && <h2 className="mb-2 mt-4 text-sm font-semibold first-letter:uppercase text-ink-muted">{dayLabel(m.startAt)}</h2>}<MeetingCard m={m} full onChange={() => void cur.mutate()} /></div>)}
        {cur.data && !cur.data.length && <Empty icon={CalendarDays} title={scope === "upcoming" ? t("Aucune réunion prévue") : t("Aucune réunion passée")}>{scope === "upcoming" && t("Planifiez la prochaine, ou lancez-en une tout de suite.")}</Empty>}<ErrorNote>{cur.error && message(cur.error)}</ErrorNote></div>
      {plan && <ScheduleDialog onClose={() => setPlan(false)} onDone={() => void up.mutate()} />}{join && <JoinDialog onClose={() => setJoin(false)} />}
    </div>
  );
}

export function HomeScreen() {
  const { me } = useApp(), { data: meetings, mutate } = useMeetings(), { data: convs = [] } = useConversations(), { data: people } = usePeople(), { data: dailies = [] } = useDailies(), { data: actions = [], mutate: reloadActions } = useSWR<ActionDto[]>("/actions", get), instant = useInstant(), [join, setJoin] = useState(false), [plan, setPlan] = useState(false);
  const due = dailies.filter((d) => d.today && !d.today.mine);
  const unread = convs.filter((c) => c.unread > 0).slice(0, 5), next = (meetings ?? []).slice(0, 4), alone = people?.length === 1;
  return (
    <div className="mx-auto max-w-5xl space-y-8 p-4 md:p-8">
      <div><h1 className="font-display text-3xl font-extrabold">{t("Bonjour")}{" "}{me.user.name.split(" ")[0]},</h1><p className="mt-1 text-ink-muted">{next.length ? t("Voici ce qui vous attend.") : t("Prêt pour vos échanges ?")}</p></div>
      <div className="grid gap-3 sm:grid-cols-3"><button className="btn-primary py-4 text-base" onClick={instant.start}><Video className="h-5 w-5" />{t("Nouvelle réunion")}</button><button className="btn border border-brand-400/50 bg-tint py-4 text-base text-link" onClick={() => setJoin(true)}><Link2 className="h-5 w-5" />{t("Rejoindre")}</button><button className="btn-soft py-4 text-base" onClick={() => setPlan(true)}><CalendarPlus className="h-5 w-5" />{t("Planifier")}</button></div>
      <ErrorNote>{instant.error}</ErrorNote>
      {alone && <div className="card flex flex-wrap items-center gap-4 p-5"><span className="grid h-11 w-11 place-items-center rounded-full bg-tint text-link"><Users className="h-5 w-5" /></span><div className="min-w-0 flex-1 basis-60"><p className="font-semibold">{t("Invitez votre équipe")}</p><p className="text-sm text-ink-muted">{t("Jigi prend vie dès que deux personnes s'y retrouvent.")}</p></div><Link className="btn-primary" href="/contacts">{t("Inviter")}</Link></div>}
      <PendingAnnouncements />
      {due.map((d) => <Link key={d.id} href={`/daily?id=${d.id}`} className="card flex items-center gap-4 p-4 hover:bg-surface-muted"><span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-tint text-link"><ClipboardCheck className="h-5 w-5" /></span><span className="min-w-0 flex-1"><b className="block font-semibold">{t`Votre Daily #${d.channel} vous attend`}</b><span className="text-sm text-ink-muted">{t`Réponses : ${d.today!.answered} sur ${d.today!.members} · avant ${time(d.today!.dueAt)}`}</span></span><span className="btn-soft px-3 py-2">{t("Remplir")}</span></Link>)}
      <div className="grid items-start gap-8 lg:grid-cols-[3fr_2fr]">
        <section><div className="mb-3 flex items-center justify-between"><h2 className="font-display text-lg font-bold">{t("Réunions à venir")}</h2><Link href="/reunions" className="text-sm font-medium text-link hover:underline">{t("Voir tout")}</Link></div><div className="space-y-3">{next.map((m) => <MeetingCard key={m.id} m={m} onChange={() => void mutate()} />)}{meetings && !next.length && <div className="card"><Empty icon={CalendarDays} title={t("Rien de prévu")}>{t("Vos prochaines réunions apparaîtront ici.")}</Empty></div>}</div></section>
        <section><div className="mb-3 flex items-center justify-between"><h2 className="font-display text-lg font-bold">{t("Messages non lus")}</h2><Link href="/messages" className="text-sm font-medium text-link hover:underline">{t("Voir tout")}</Link></div><div className="card divide-y divide-line">{unread.map((c) => <Link key={c.id} href={`/messages/${c.id}`} className="flex items-center gap-3 p-3.5 text-sm hover:bg-surface-muted">{c.kind === "GROUP" ? <GroupIcon size={36} /> : <Avatar name={c.name} id={peerId(c, me.membershipId)} size={36} />}<span className="min-w-0 flex-1 truncate font-semibold">{c.kind === "CHANNEL" && "#"}{c.name}</span><Badge n={c.unread} strong={c.mentions > 0 || c.kind !== "CHANNEL"} /></Link>)}{!unread.length && <Empty icon={MessageCircle} title={t("Vous êtes à jour")} />}</div>{actions.length > 0 && <><h2 className="mb-3 mt-8 flex items-center gap-2 font-display text-lg font-bold"><ListTodo className="h-5 w-5 text-link" />{t("Mes actions")}</h2><ul className="card divide-y divide-line">{actions.slice(0, 6).map((a) => <ActionRow key={a.id} a={a} where onChange={() => void reloadActions()} />)}</ul></>}</section>
      </div>
      {join && <JoinDialog onClose={() => setJoin(false)} />}{plan && <ScheduleDialog onClose={() => setPlan(false)} onDone={() => void mutate()} />}
    </div>
  );
}

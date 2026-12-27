"use client";
import Link from "next/link";
import { ClipboardCheck, ListTodo, Mic, Plus, Send, Settings2, Sparkles, Trash2, X } from "lucide-react";
import { useEffect, useState } from "react";
import useSWR from "swr";
import { FileList, UploadList, VoiceRecorder, canRecord, useUploads } from "@/components/messages/attachments";
import { Avatar, Empty, ErrorNote, Field, Modal } from "@/components/ui";
import { useApp, useConversations, useDailies } from "@/components/shell/context";
import type { SummaryDto } from "@/domain/daily-summary";
import { DEFAULT_QUESTIONS, WEEKDAYS, recapText } from "@/domain/daily";
import { api, get, message } from "@/lib/api";
import { cn } from "@/lib/cn";
import { time } from "@/lib/format";
import type { ActionDto, DailyDto, DailyRunDto, FileDto } from "@/lib/types";
import { locale, t } from "@/lib/i18n";

const longDay = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString(locale(), { weekday: "long", day: "numeric", month: "long" });
const STATUS = { TODO: "À faire", DOING: "En cours", DONE: "Terminée" } as const;

export function ActionRow({ a, onChange, where }: { a: ActionDto; onChange: () => void; where?: boolean }) {
  const [error, setError] = useState(""), late = a.dueOn && a.status !== "DONE" && a.dueOn < new Date().toLocaleDateString("en-CA");
  const act = async (fn: () => Promise<unknown>) => { setError(""); try { await fn(); } catch (e) { setError(message(e)); } onChange(); };
  return (
    <li className="p-3 text-sm" data-testid="action"><div className="flex items-center gap-3">
      {!where && <span title={a.assignee}><Avatar name={a.assignee} id={a.assigneeId} size={28} /></span>}
      <span className="min-w-0 flex-1"><span className={cn("block break-words font-medium", a.status === "DONE" && "text-ink-muted line-through")}>{a.title}</span><span className="text-xs text-ink-muted">{where ? <Link href={a.dailyId ? `/daily?id=${a.dailyId}` : `/reunions/${a.meetingId}`} className="hover:underline">{a.channel}</Link> : a.assignee}{a.dueOn && <span className={cn(late && "font-semibold text-red-700 dark:text-red-300")}> · {late ? `${t("en retard,")} ` : ""}{t("pour le")}{" "}{new Date(`${a.dueOn}T12:00:00`).toLocaleDateString(locale(), { day: "numeric", month: "short" })}</span>}</span></span>
      <select className="rounded-lg border border-line bg-surface px-2 py-1.5 text-xs font-medium disabled:opacity-60" aria-label={t`État de « ${a.title} »`} value={a.status} disabled={!a.canUpdate} onChange={(e) => void act(() => api(`/actions/${a.id}`, "PATCH", { status: e.target.value }))}>{Object.entries(STATUS).map(([v, l]) => <option key={v} value={v}>{t(l)}</option>)}</select>
      {a.canManage && <button className="p-1 text-ink-muted hover:text-ink" aria-label={t`Supprimer « ${a.title} »`} onClick={() => { if (confirm(t`Supprimer l'action « ${a.title} » ?`)) void act(() => api(`/actions/${a.id}`, "DELETE")); }}><Trash2 className="h-4 w-4" /></button>}</div>
      <ErrorNote>{error}</ErrorNote></li>
  );
}

function SettingsDialog({ daily, taken, onClose, onDone }: { daily?: DailyDto; taken: string[]; onClose: () => void; onDone: (id: string) => void }) {
  const { me } = useApp(), { data: convs = [] } = useConversations(), channels = convs.filter((c) => c.kind === "CHANNEL" && c.joined && (c.canManage || me.role === "MANAGER") && !taken.includes(c.id));
  const [days, setDays] = useState(daily?.days ?? [1, 2, 3, 4, 5]), [questions, setQuestions] = useState(daily?.questions ?? DEFAULT_QUESTIONS.map((q) => t(q))), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const zone = daily?.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
  const save = async (body: object) => { setBusy(true); setError(""); try { const r = daily ? (await api(`/daily/${daily.id}`, "PATCH", body), { id: daily.id }) : await api<{ id: string }>("/daily", "POST", body); onDone(r.id); onClose(); } catch (e) { setError(message(e)); setBusy(false); } };
  if (!daily && !channels.length) return <Modal title={t("Nouveau Daily")} onClose={onClose}><p className="mb-4 text-sm text-ink-muted">{t("Un Daily se rattache à un canal que vous gérez et qui n'en a pas encore. Créez d'abord un canal pour votre équipe.")}</p><Link className="btn-primary w-full" href="/messages">{t("Aller aux messages")}</Link></Modal>;
  return (
    <Modal title={daily ? t`Daily de #${daily.channel}` : t("Nouveau Daily")} onClose={onClose}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); void save({ ...(daily ? {} : { conversationId: f.get("channel") }), days, dueTime: f.get("due"), timezone: zone, questions: questions.map((q) => q.trim()).filter(Boolean) }); }}>
        {!daily && <Field label={t("Canal de l'équipe")} hint={t("Ses membres répondent et lisent les réponses des autres.")}><select name="channel" className="field" required defaultValue=""><option value="" disabled>{t("Choisir un canal")}</option>{channels.map((c) => <option key={c.id} value={c.id}>#{c.name}</option>)}</select></Field>}
        <fieldset><legend className="mb-1.5 text-sm font-medium">{t("Jours")}</legend><div className="flex flex-wrap gap-1.5">{WEEKDAYS.map((l, i) => <button type="button" key={l} aria-pressed={days.includes(i + 1)} onClick={() => setDays(days.includes(i + 1) ? days.filter((d) => d !== i + 1) : [...days, i + 1])} className={cn("rounded-lg border px-2.5 py-1.5 text-sm", days.includes(i + 1) ? "border-brand-400 bg-tint font-medium text-link" : "border-line text-ink-muted")}>{t(l)}</button>)}</div></fieldset>
        <Field label={t("À remplir avant")} hint={t`Heure de ${zone}. Une première réponse en retard reste acceptée jusqu'au soir.`}><input name="due" type="time" className="field" defaultValue={daily?.dueTime ?? "10:00"} required /></Field>
        <fieldset className="space-y-2"><legend className="mb-1.5 text-sm font-medium">{t("Questions")}</legend>{questions.map((q, i) => <div key={i} className="flex gap-1"><input className="field" aria-label={t`Question ${i + 1}`} value={q} maxLength={200} onChange={(e) => setQuestions(questions.map((x, j) => (j === i ? e.target.value : x)))} />{questions.length > 1 && <button type="button" className="icon-btn" aria-label={t`Retirer la question ${i + 1}`} onClick={() => setQuestions(questions.filter((_, j) => j !== i))}><X className="h-4 w-4" /></button>}</div>)}{questions.length < 6 && <button type="button" className="text-sm font-medium text-link" onClick={() => setQuestions([...questions, ""])}>{t("Ajouter une question")}</button>}</fieldset>
        {daily && <p className="text-xs text-ink-muted">{t("Si quelqu'un a déjà répondu aujourd'hui, les changements s'appliquent au prochain Daily.")}</p>}
        <ErrorNote>{error}</ErrorNote><button className="btn-primary w-full" disabled={busy}>{daily ? t("Enregistrer") : t("Créer le Daily")}</button>
        {daily && <button type="button" className="btn-soft w-full" disabled={busy} onClick={() => void save({ active: !daily.active })}>{daily.active ? t("Mettre en pause") : t("Reprendre")}</button>}
      </form>
    </Modal>
  );
}

/** Réponse vocale à une question : une seule, réécoutable avant l'envoi. */
function VoiceAnswer({ conversationId, question, value, onChange, onBusy }: { conversationId: string; question: string; value: FileDto | null; onChange: (f: FileDto | null) => void; onBusy: (b: boolean) => void }) {
  const up = useUploads(conversationId), [rec, setRec] = useState(false), ready = !up.busy && up.list.some((u) => u.file), waiting = rec || up.list.length > 0;
  useEffect(() => { if (ready) onChange(up.take()[0] ?? null); });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { onBusy(waiting); return () => onBusy(false); }, [waiting]);
  if (rec) return <VoiceRecorder label={t("Garder cette réponse vocale")} onCancel={() => setRec(false)} onDone={(f) => { setRec(false); up.add([f]); }} />;
  if (up.list.length) return <UploadList uploads={up} />;
  if (value) return <div className="flex items-center gap-2"><FileList files={[value]} /><button type="button" className="icon-btn" aria-label={t`Retirer la réponse vocale : ${question}`} onClick={() => onChange(null)}><Trash2 className="h-4 w-4" /></button></div>;
  return <button type="button" className="flex items-center gap-1.5 text-sm font-medium text-link" aria-label={t`Répondre à la voix : ${question}`} onClick={() => setRec(true)}><Mic className="h-4 w-4" />{t("Répondre à la voix")}</button>;
}

function AnswerForm({ run, onDone, onCancel }: { run: DailyRunDto; onDone: () => void; onCancel?: () => void }) {
  const { me } = useApp(), key = `jigi-brouillon:${me.membershipId}:${run.id}:${run.day}`;
  const [answers, setAnswers] = useState<string[]>(run.mine?.answers.length ? run.mine.answers : run.questions.map(() => "")), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const [voices, setVoices] = useState<(FileDto | null)[]>(() => run.questions.map((_, i) => run.mine?.voices[i] ?? null)), [pending, setPending] = useState<number[]>([]), [mic, setMic] = useState(false);
  useEffect(() => setMic(me.filesEnabled && canRecord()), [me.filesEnabled]);
  // Brouillon gardé sur l'appareil : une coupure ou un rechargement ne perd rien.
  useEffect(() => { try { const d = JSON.parse(localStorage.getItem(key) ?? "null") as string[] | null; if (Array.isArray(d) && d.length === run.questions.length) setAnswers(d); } catch { /* stockage refusé */ } }, [key, run.questions.length]);
  const edit = (a: string[]) => { setAnswers(a); try { localStorage.setItem(key, JSON.stringify(a)); } catch { /* stockage refusé */ } };
  const send = async (absent: boolean) => { setBusy(true); setError(""); try { await api(`/daily/${run.id}/response`, "POST", absent ? { absent } : { answers, voices: voices.map((v) => v?.id ?? null) }); try { localStorage.removeItem(key); } catch { /* stockage refusé */ } onDone(); } catch (e) { setError(message(e)); setBusy(false); } };
  return (
    <form className="card space-y-4 p-5" onSubmit={(e) => { e.preventDefault(); void send(false); }}>
      <div className="flex flex-wrap items-baseline justify-between gap-2"><h2 className="font-display text-lg font-bold">{t("Votre point du jour")}</h2><span className="text-sm text-ink-muted">{new Date() < new Date(run.dueAt) ? t`À remplir avant ${time(run.dueAt)}` : t`Échéance passée (${time(run.dueAt)}), réponse encore possible`}</span></div>
      {run.questions.map((q, i) => <div key={i} className="space-y-2"><Field label={q}><textarea className="field" rows={2} maxLength={2000} value={answers[i] ?? ""} onChange={(e) => edit(run.questions.map((_, j) => (j === i ? e.target.value : answers[j] ?? "")))} /></Field>{(mic || voices[i]) && <VoiceAnswer conversationId={run.conversationId} question={q} value={voices[i] ?? null} onChange={(f) => setVoices((l) => l.map((x, j) => (j === i ? f : x)))} onBusy={(b) => setPending((l) => (b ? [...l, i] : l.filter((x) => x !== i)))} />}</div>)}
      <ErrorNote>{error}</ErrorNote><div className="flex flex-wrap gap-2"><button className="btn-primary" disabled={busy || pending.length > 0 || (!answers.some((a) => a.trim()) && !voices.some(Boolean))}><Send className="h-4 w-4" />{t("Envoyer")}</button><button type="button" className="btn-soft" disabled={busy} onClick={() => void send(true)}>{t("Je suis absent aujourd'hui")}</button>{onCancel && <button type="button" className="btn-soft" onClick={onCancel}>{t("Annuler")}</button>}</div>
    </form>
  );
}

function RecapDialog({ run, onClose, onAssign }: { run: DailyRunDto; onClose: () => void; onAssign: (a: { title: string; who?: string }) => void }) {
  const { me } = useApp(), [text, setText] = useState(() => recapText(t`Daily du ${longDay(run.day)}`, run.questions, run.responses, run.missing, t)), [clientId] = useState(() => crypto.randomUUID()), [error, setError] = useState(""), [busy, setBusy] = useState<"" | "ai" | "send">(""), [ai, setAi] = useState<SummaryDto | null>(null);
  return (
    <Modal title={t("Récapitulatif")} onClose={onClose}><form className="space-y-4" onSubmit={async (e) => { e.preventDefault(); setBusy("send"); setError(""); try { await api(`/daily/${run.id}/recap`, "POST", { clientId, text, jobId: ai?.jobId }); onClose(); } catch (err) { setError(message(err)); setBusy(""); } }}>
      {me.aiEnabled && <button type="button" className="btn-soft w-full" disabled={!!busy} onClick={async () => { setBusy("ai"); setError(""); try { const r = await api<SummaryDto>(`/daily/${run.id}/summary`, "POST", { day: run.day }); setAi(r); setText(r.text); } catch (err) { setError(message(err)); } setBusy(""); }}><Sparkles className="h-4 w-4" />{busy === "ai" ? t("Synthèse en cours…") : ai ? t("Refaire la synthèse") : t("Proposer une synthèse")}</button>}
      {ai && <p className="rounded-lg bg-amber-500/15 px-3 py-2 text-sm">{t("Proposition de l'IA : comparez-la aux réponses avant de publier.")}</p>}
      <Field label={t`Relisez et corrigez avant de publier dans #${run.channel}`}><textarea className="field" rows={14} maxLength={8000} value={text} onChange={(e) => setText(e.target.value)} /></Field>
      {!!ai?.actions.length && <fieldset><legend className="mb-1.5 text-sm font-medium">{t("Actions proposées")}</legend><ul className="divide-y divide-line rounded-lg border border-line">{ai.actions.map((a, i) => <li key={i} className="flex items-center gap-3 px-3 py-2 text-sm"><span className="min-w-0 flex-1">{a.title}{a.assignee && <span className="text-ink-muted"> · {a.assignee}</span>}</span><button type="button" className="btn-soft px-3 py-1.5 text-xs" onClick={() => onAssign({ title: a.title, who: run.members.find((m) => m.name === a.assignee)?.id })}>{t("Confier")}</button></li>)}</ul></fieldset>}
      <ErrorNote>{error}</ErrorNote><button className="btn-primary w-full" disabled={!!busy || !text.trim()}>{t("Publier dans le canal")}</button></form></Modal>);
}
function ActionDialog({ run, draft, onClose, onDone }: { run: DailyRunDto; draft?: { title: string; who?: string }; onClose: () => void; onDone: () => void }) {
  const [error, setError] = useState(""), [busy, setBusy] = useState(false);
  return <Modal title={t("Nouvelle action")} onClose={onClose}><form className="space-y-4" onSubmit={async (e) => { e.preventDefault(); setBusy(true); const f = new FormData(e.currentTarget); try { await api("/actions", "POST", { dailyId: run.id, title: f.get("title"), assigneeId: f.get("who"), dueOn: f.get("due") || null }); onDone(); onClose(); } catch (err) { setError(message(err)); setBusy(false); } }}>
    <Field label={t("Action")}><input name="title" className="field" maxLength={200} defaultValue={draft?.title} required autoFocus /></Field><div className="grid grid-cols-2 gap-3"><Field label={t("Confier à")}><select name="who" className="field" required defaultValue={draft?.who ?? ""}><option value="" disabled>{t("Choisir")}</option>{run.members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></Field><Field label={t("Échéance (facultatif)")}><input name="due" type="date" className="field" /></Field></div>
    <ErrorNote>{error}</ErrorNote><button className="btn-primary w-full" disabled={busy}>{t("Confier l'action")}</button></form></Modal>;
}

function Run({ id, onChange }: { id: string; onChange: () => void }) {
  const [day, setDay] = useState(""), { data: run, error, mutate } = useSWR<DailyRunDto>(`/daily/${id}${day ? `?jour=${day}` : ""}`, get, { refreshInterval: 15_000, keepPreviousData: true }), [edit, setEdit] = useState(false), [recap, setRecap] = useState(false), [action, setAction] = useState<{ title: string; who?: string } | null>(null);
  if (!run) return <ErrorNote>{error && message(error)}</ErrorNote>;
  const done = () => { setEdit(false); void mutate(); onChange(); }, past = run.history.filter((d) => !(run.isToday && d === run.day));
  return (
    <div className="grid items-start gap-6 lg:grid-cols-[1fr_340px]">
      <div className="min-w-0 space-y-4">
        <div className="flex flex-wrap items-center gap-2"><h2 className="mr-auto font-semibold first-letter:uppercase">{longDay(run.day)}</h2>{past.length > 0 && <select className="field w-auto" aria-label={t("Choisir une journée")} value={run.isToday ? "" : run.day} onChange={(e) => { setEdit(false); setDay(e.target.value); }}><option value="">{t("Aujourd'hui")}</option>{past.map((d) => <option key={d} value={d}>{longDay(d)}</option>)}</select>}{run.canManage && run.responses.length > 0 && <button className="btn-soft" onClick={() => setRecap(true)}><ClipboardCheck className="h-4 w-4" />{t("Récapitulatif")}</button>}</div>
        {run.canAnswer && (!run.mine || edit) && <AnswerForm key={run.day} run={run} onDone={done} onCancel={run.mine ? () => setEdit(false) : undefined} />}
        {!run.planned && <div className="card"><Empty icon={ClipboardCheck} title={t("Pas de Daily aujourd'hui")}>{t("Les journées passées restent consultables.")}</Empty></div>}
        {run.responses.map((r) => <article key={r.memberId} className="card p-4" data-testid="reponse"><header className="flex items-center gap-3"><Avatar name={r.name} id={r.memberId} size={36} /><span className="flex-1"><b className="block text-sm font-semibold">{r.name}</b><span className="text-xs text-ink-muted">{r.absent ? t("Absent") : time(r.at)}</span></span>{run.mine && run.canAnswer && !edit && <MineEdit id={r.memberId} onEdit={() => setEdit(true)} />}</header>
          {!r.absent && <dl className="mt-3 space-y-3 text-sm">{run.questions.map((q, i) => (r.answers[i] || r.voices[i]) && <div key={i}><dt className="text-xs font-medium text-ink-muted">{q}</dt><dd className="mt-0.5 whitespace-pre-wrap break-words">{r.answers[i]}{r.voices[i] && <FileList files={[r.voices[i]]} />}</dd></div>)}</dl>}</article>)}
        {run.planned && run.missing.length > 0 && <p className="text-sm text-ink-muted">{run.isToday && new Date() < new Date(run.dueAt) ? t("En attente :") : t("Sans réponse :")}{" "}{run.missing.join(", ")}</p>}
      </div>
      <section><div className="mb-3 flex items-center justify-between"><h2 className="font-display text-lg font-bold">{t("Actions")}</h2>{run.canManage && <button className="btn-soft px-3 py-1.5" onClick={() => setAction({ title: "" })}><Plus className="h-4 w-4" />{t("Ajouter")}</button>}</div>
        <div className="card">{run.actions.length ? <ul className="divide-y divide-line">{run.actions.map((a) => <ActionRow key={a.id} a={a} onChange={() => void mutate()} />)}</ul> : <Empty icon={ListTodo} title={t("Aucune action en cours")} />}</div></section>
      {recap && <RecapDialog run={run} onClose={() => setRecap(false)} onAssign={setAction} />}{action && <ActionDialog run={run} draft={action} onClose={() => setAction(null)} onDone={() => void mutate()} />}
    </div>
  );
}
function MineEdit({ id, onEdit }: { id: string; onEdit: () => void }) { const { me } = useApp(); return me.membershipId === id ? <button className="btn-soft px-3 py-1.5 text-xs" onClick={onEdit}>{t("Modifier")}</button> : null; }

export function DailyScreen({ initial }: { initial?: string }) {
  const { data, error, mutate } = useDailies(), [picked, setPicked] = useState(initial), [dialog, setDialog] = useState<"new" | "edit" | null>(null);
  const cur = data?.find((d) => d.id === picked) ?? data?.find((d) => d.today && !d.today.mine) ?? data?.[0];
  return (
    <div className="mx-auto max-w-6xl space-y-5 p-4 md:p-8">
      <div className="flex flex-wrap items-center gap-2"><div className="mr-auto"><h1 className="font-display text-2xl font-bold">{t("Daily")}</h1><p className="mt-1 text-sm text-ink-muted">{t("Le point d'équipe à l'écrit ou à la voix, chacun à son heure.")}</p></div>{cur?.canManage && <button className="btn-soft" onClick={() => setDialog("edit")}><Settings2 className="h-4 w-4" />{t("Réglages")}</button>}<button className="btn-primary" onClick={() => setDialog("new")}><Plus className="h-4 w-4" />{t("Nouveau Daily")}</button></div>
      <ErrorNote>{error && message(error)}</ErrorNote>
      {data && data.length > 1 && <div className="flex flex-wrap gap-2" role="group" aria-label={t("Équipe")}>{data.map((d) => <button key={d.id} aria-pressed={cur?.id === d.id} onClick={() => setPicked(d.id)} className={cn("rounded-full border px-3.5 py-1.5 text-sm font-medium", cur?.id === d.id ? "border-brand-400 bg-tint text-link" : "border-line bg-surface text-ink-muted")}>#{d.channel}{d.today && <span className="ml-2 text-xs">{d.today.answered}/{d.today.members}</span>}</button>)}</div>}
      {cur && !cur.active && <p className="rounded-lg bg-surface-muted px-3 py-2 text-sm text-ink-muted">{t("Ce Daily est en pause.")}</p>}
      {cur && <Run key={cur.id} id={cur.id} onChange={() => void mutate()} />}
      {data && !data.length && <div className="card"><Empty icon={ClipboardCheck} title={t("Aucun Daily pour l'instant")}>{t("Choisissez un canal, des questions et une heure : chacun répond quand il peut, et tout le monde voit où en est l'équipe.")}</Empty></div>}
      {dialog && <SettingsDialog daily={dialog === "edit" ? cur : undefined} taken={(data ?? []).map((d) => d.conversationId)} onClose={() => setDialog(null)} onDone={(id) => { setPicked(id); void mutate(); }} />}
    </div>
  );
}

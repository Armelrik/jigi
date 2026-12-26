"use client";
import Link from "next/link";
import { useRef, useState } from "react";
import useSWR from "swr";
import { ArrowLeft, Download, FileText, Loader2, RefreshCw, Trash2, Video } from "lucide-react";
import { ActionRow } from "@/components/daily";
import { usePeople } from "@/components/shell/context";
import { Empty, ErrorNote } from "@/components/ui";
import { clock, type Minutes, type Point } from "@/domain/minutes";
import { fileSize } from "@/domain/files";
import { api, get, message } from "@/lib/api";
import { dayLabel, time } from "@/lib/format";
import { lang, t } from "@/lib/i18n";
import type { RecordingDto, ReportDto } from "@/lib/types";

const PARTS = [["summary", "Résumé"], ["decisions", "Décisions"], ["questions", "Questions ouvertes"], ["actions", "Actions"]] as const;
const moving = (r: RecordingDto) => ["STARTING", "RECORDING", "PROCESSING"].includes(r.state) || r.text === "RUNNING" || r.minutesState === "RUNNING";
const At = ({ ms, go }: { ms: number | null; go: (ms: number) => void }) => (ms === null ? null : <button type="button" className="shrink-0 rounded bg-tint px-1.5 py-0.5 text-xs font-medium tabular-nums text-link hover:underline" aria-label={t`Écouter à ${clock(ms)}`} onClick={() => go(ms)}>{clock(ms)}</button>);

export function ReportScreen({ id }: { id: string }) {
  const { data, error, mutate } = useSWR<ReportDto>(`/meetings/${id}/recordings`, get, { refreshInterval: (d) => (d?.recordings.some(moving) ? 5000 : 0) });
  return (
    <div className="mx-auto max-w-4xl space-y-6 p-4 md:p-8">
      <div><Link href="/reunions" className="mb-3 inline-flex items-center gap-1.5 text-sm font-medium text-link hover:underline"><ArrowLeft className="h-4 w-4" />{t("Réunions")}</Link>{data && <><h1 className="font-display text-2xl font-bold">{data.title}</h1><p className="text-sm text-ink-muted first-letter:uppercase">{dayLabel(data.startAt)} · {time(data.startAt)}</p></>}</div>
      <ErrorNote>{error && message(error)}</ErrorNote>
      {data?.recordings.map((r) => <Taped key={`${r.id}:${r.minutesState}`} r={r} many={data.recordings.length > 1} days={data.keptDays} reload={() => void mutate()} />)}
      {data && !data.recordings.length && <div className="card"><Empty icon={Video} title={t("Aucun enregistrement")}>{t("Cette réunion n'a pas été enregistrée, ou l'enregistrement a été effacé.")}</Empty></div>}
      {!!data?.actions.length && <section><h2 className="mb-3 font-display text-lg font-bold">{t("Actions confiées")}</h2><ul className="card divide-y divide-line">{data.actions.map((a) => <ActionRow key={a.id} a={a} onChange={() => void mutate()} />)}</ul></section>}
    </div>
  );
}

function Taped({ r, many, days, reload }: { r: RecordingDto; many: boolean; days: number; reload: () => void }) {
  const media = useRef<HTMLMediaElement | null>(null), [error, setError] = useState(""), [busy, setBusy] = useState(false), src = `/api/v1/recordings/${r.id}/media${r.video ? "?video" : ""}`;
  const go = (ms: number) => { const m = media.current; if (m) { m.currentTime = ms / 1000; void m.play().catch(() => {}); m.scrollIntoView({ block: "center", behavior: "smooth" }); } };
  const act = async (fn: () => Promise<unknown>) => { setError(""); setBusy(true); try { await fn(); } catch (e) { setError(message(e)); } setBusy(false); reload(); };
  const wait = (text: string) => <p role="status" className="flex items-center gap-2 text-sm text-ink-muted"><Loader2 className="h-4 w-4 animate-spin" />{text}</p>;
  const again = (label: string) => r.canManage && r.aiReady && r.audio && <button className="btn-soft" disabled={busy} onClick={() => void act(() => api(`/recordings/${r.id}`, "POST"))}><RefreshCw className="h-4 w-4" />{label}</button>;
  return (
    <section className="card space-y-5 p-5" data-testid="enregistrement">
      {many && <h2 className="font-semibold">{t`Enregistrement de ${time(r.at)}`}</h2>}
      {(r.state === "STARTING" || r.state === "RECORDING") && wait(t("Enregistrement en cours…"))}
      {r.state === "PROCESSING" && wait(t("L'enregistrement arrive, cela peut prendre quelques minutes."))}
      {r.state === "FAILED" && <p className="text-sm">{t("L'enregistrement a échoué : aucun fichier n'a été reçu.")}</p>}
      {r.state === "EXPIRED" && <p className="text-sm text-ink-muted">{t("Le son et la transcription ont été effacés à la fin de leur durée de conservation.")}</p>}
      {r.state === "READY" && <div className="space-y-3">
        {r.video ? <video ref={(e) => { media.current = e; }} src={src} controls playsInline preload="metadata" className="aspect-video w-full rounded-xl bg-black" /> : <audio ref={(e) => { media.current = e; }} src={src} controls preload="metadata" className="w-full" />}
        {r.videoFailed && <p className="text-sm">{t("L'image n'a pas pu être enregistrée. Le son est complet.")}</p>}
        <div className="flex flex-wrap items-center gap-2 text-sm"><a className="btn-soft" href={`${src}${r.video ? "&" : "?"}telecharger`}><Download className="h-4 w-4" />{r.video ? t("Vidéo") : t("Son")} · {fileSize(r.size, lang())}</a>{r.video && r.audio && <a className="btn-soft" href={`/api/v1/recordings/${r.id}/media?telecharger`}><Download className="h-4 w-4" />{t("Son seul")}</a>}{r.text === "DONE" && r.segments.length > 0 && <a className="btn-soft" href={`/api/v1/recordings/${r.id}/transcript`}><FileText className="h-4 w-4" />{t("Transcription")}</a>}
          <span className="text-xs text-ink-muted">{t`Effacé après ${days} jours`}</span></div>
      </div>}
      {r.state === "READY" && r.text === "NONE" && again(t("Transcrire et résumer"))}
      {r.text === "RUNNING" && wait(r.progress ? t`Transcription en cours : ${r.progress} %` : t("Transcription en cours…"))}
      {r.text === "FAILED" && <div className="flex flex-wrap items-center gap-3 text-sm"><p>{r.audio ? t("La transcription n'a pas abouti.") : t("Transcription impossible : le son n'a pas été reçu séparément.")}</p>{again(t("Réessayer"))}</div>}
      {r.minutesState === "RUNNING" && wait(t("Compte rendu en préparation…"))}
      {r.minutesState === "FAILED" && <div className="flex flex-wrap items-center gap-3 text-sm"><p>{t("Le compte rendu n'a pas pu être préparé. La transcription reste disponible.")}</p>{again(t("Réessayer"))}</div>}
      {r.minutesState === "REJECTED" && again(t("Préparer un nouveau compte rendu"))}
      {r.minutesState === "DRAFT" && (r.minutes ? <Review r={r} m={r.minutes} go={go} busy={busy} act={act} /> : <p className="text-sm text-ink-muted">{t("Le compte rendu attend la relecture de l'organisateur.")}</p>)}
      {r.minutesState === "APPROVED" && r.minutes && <div className="space-y-4 border-t border-line pt-4"><h2 className="font-display text-lg font-bold">{t("Compte rendu")}</h2>{PARTS.map(([k, label]) => r.minutes![k].length > 0 && <div key={k}><h3 className="mb-1.5 text-sm font-semibold">{t(label)}</h3><ul className="space-y-1.5 text-sm">{r.minutes![k].map((p, i) => <li key={i} className="flex items-start gap-2">{r.state === "READY" && <At ms={p.at} go={go} />}<span className="min-w-0 break-words">{p.text}</span></li>)}</ul></div>)}</div>}
      {r.text === "DONE" && <details className="border-t border-line pt-4" open={r.minutesState === "NONE"}><summary className="cursor-pointer font-display text-lg font-bold">{t("Transcription")}</summary>{r.segments.length ? <><p className="mt-2 text-xs text-ink-muted">{t("Automatique : elle peut contenir des erreurs, et les voix ne sont pas identifiées.")}</p><ol className="mt-3 max-h-[60vh] space-y-3 overflow-y-auto text-sm" data-testid="transcription">{r.segments.map((x, i) => <li key={i} className="flex items-start gap-3"><At ms={x.s} go={go} /><p className="min-w-0 break-words">{x.t}</p></li>)}</ol></> : <p className="mt-2 text-sm text-ink-muted">{t("Aucune parole n'a été reconnue.")}</p>}</details>}
      <ErrorNote>{error}</ErrorNote>
      {r.canManage && ["READY", "FAILED", "EXPIRED"].includes(r.state) && <button className="btn text-sm text-red-700 hover:bg-red-500/10 dark:text-red-300" disabled={busy} onClick={() => { if (confirm(t("Effacer définitivement cet enregistrement, sa transcription et son compte rendu, pour tout le monde ?"))) void act(() => api(`/recordings/${r.id}`, "DELETE")); }}><Trash2 className="h-4 w-4" />{t("Effacer l'enregistrement")}</button>}
    </section>
  );
}

type Line = Point & { key: number; who: string; due: string };
function Review({ r, m, go, busy, act }: { r: RecordingDto; m: Minutes; go: (ms: number) => void; busy: boolean; act: (fn: () => Promise<unknown>) => Promise<void> }) {
  const { data: people = [] } = usePeople(), [v, setV] = useState(() => { let key = 0; const of = (l: Point[]): Line[] => l.map((p) => ({ ...p, key: key++, who: "", due: "" })); return { summary: of(m.summary), decisions: of(m.decisions), questions: of(m.questions), actions: of(m.actions) }; });
  type K = keyof typeof v;
  const set = (k: K, key: number, p: Partial<Line> | null) => setV((x) => ({ ...x, [k]: p ? x[k].map((l) => (l.key === key ? { ...l, ...p } : l)) : x[k].filter((l) => l.key !== key) }));
  const send = (approve: boolean) => act(() => { const of = (l: Line[]) => l.filter((p) => p.text.trim()).map(({ text, at }) => ({ text, at })); return api(`/recordings/${r.id}/minutes`, "POST", { approve, minutes: { summary: of(v.summary), decisions: of(v.decisions), questions: of(v.questions), actions: of(v.actions) }, actions: v.actions.filter((a) => a.who && a.text.trim()).map((a) => ({ title: a.text.trim().slice(0, 200), assigneeId: a.who, dueOn: a.due || null })) }); });
  return (
    <div className="space-y-4 rounded-xl border border-brand-400/50 bg-tint/40 p-4" data-testid="relecture">
      <div><h2 className="font-display text-lg font-bold">{t("Compte rendu à relire")}</h2><p className="text-sm text-ink-muted">{t("Proposition de l'IA, visible de vous seul. Vérifiez chaque point avec l'horaire, corrigez, puis validez pour la partager avec les participants.")}</p></div>
      {PARTS.map(([k, label]) => v[k].length > 0 && <div key={k}><h3 className="mb-1.5 text-sm font-semibold">{t(label)}</h3><ul className="space-y-2">{v[k].map((p) => <li key={p.key} className="flex flex-wrap items-center gap-2"><At ms={p.at} go={go} /><textarea rows={p.text.length > 90 ? 2 : 1} className="field min-w-0 flex-1 basis-56 py-1.5" maxLength={1000} value={p.text} aria-label={t(label)} onChange={(e) => set(k, p.key, { text: e.target.value })} /><button type="button" className="p-1 text-ink-muted hover:text-ink" aria-label={t`Retirer « ${p.text} »`} onClick={() => set(k, p.key, null)}><Trash2 className="h-4 w-4" /></button>
        {k === "actions" && <span className="flex w-full flex-wrap gap-2 pl-1 text-sm"><select className="field w-auto py-1.5" aria-label={t`Confier « ${p.text} » à`} value={p.who} onChange={(e) => set(k, p.key, { who: e.target.value })}><option value="">{t("Ne pas confier")}</option>{people.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>{p.who && <input type="date" className="field w-auto py-1.5" aria-label={t("Échéance")} value={p.due} onChange={(e) => set(k, p.key, { due: e.target.value })} />}</span>}</li>)}</ul></div>)}
      {!PARTS.some(([k]) => v[k].length) && <p className="text-sm">{t("Rien d'important n'a été relevé.")}</p>}
      <div className="flex flex-wrap gap-2"><button className="btn-primary" disabled={busy} onClick={() => void send(true)}>{t("Valider et partager")}</button><button className="btn-soft" disabled={busy} onClick={() => void send(false)}>{t("Rejeter")}</button></div>
    </div>
  );
}

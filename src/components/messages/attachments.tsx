"use client";
import { Download, FileText, Image as ImageIcon, Mic, RotateCcw, SendHorizontal, Trash2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { FILES_PER_MESSAGE } from "@/domain/files";
import { api, message } from "@/lib/api";
import type { FileDto } from "@/lib/types";
import { size, t } from "@/lib/i18n";
import { cleanPhoto, lighten, saverOn } from "@/lib/saver";

export interface Upload { key: string; source: File; /** Version réellement envoyée, si elle a été allégée. */ sent?: File; progress: number; file?: FileDto; error?: string }
/** Envoi direct au stockage, avec progression (fetch ne sait pas la mesurer). */
function put(url: string, f: File, onProgress: (p: number) => void, signal: AbortSignal) {
  return new Promise<void>((ok, ko) => {
    const x = new XMLHttpRequest(), fail = () => ko(new Error(t("L'envoi a été interrompu. Vérifiez votre réseau.")));
    x.open("PUT", url); x.setRequestHeader("content-type", "application/octet-stream"); x.upload.onprogress = (e) => onProgress(e.loaded / f.size);
    x.onload = () => (x.status < 300 ? ok() : fail()); x.onerror = fail; x.onabort = fail; signal.addEventListener("abort", () => x.abort()); x.send(f);
  });
}
export function useUploads(conversationId: string, /** Photos toujours réduites et sans données cachées. */ clean = false) {
  const [list, setList] = useState<Upload[]>([]), aborts = useRef(new Map<string, AbortController>());
  useEffect(() => { const a = aborts.current; return () => a.forEach((c) => c.abort()); }, []);
  const patch = (key: string, p: Partial<Upload>) => setList((l) => l.map((u) => (u.key === key ? { ...u, ...p } : u)));
  const drop = (id: string) => void api(`/files/${id}`, "DELETE").catch(() => {});
  const run = async (key: string, original: File, full = false) => {
    const c = new AbortController(); aborts.current.set(key, c); let id = "";
    try {
      const source = clean ? await cleanPhoto(original) : full ? original : await lighten(original); if (c.signal.aborted) return;
      patch(key, { sent: source === original ? undefined : source });
      const r = await api<{ file: FileDto; url: string }>(`/conversations/${conversationId}/files`, "POST", { name: source.name, size: source.size, mime: source.type }); id = r.file.id;
      if (c.signal.aborted) return drop(id);
      await put(r.url, source, (progress) => patch(key, { progress }), c.signal);
      patch(key, { file: await api<FileDto>(`/files/${id}`, "POST"), progress: 1 });
    } catch (e) { if (id) drop(id); patch(key, { error: message(e) }); }
  };
  return {
    clean, list, busy: list.some((u) => !u.file && !u.error),
    add: (files: Iterable<File>) => { const next = [...files].slice(0, FILES_PER_MESSAGE - list.length).map((source): Upload => ({ key: crypto.randomUUID(), source, progress: 0 })); setList((l) => [...l, ...next]); next.forEach((u) => void run(u.key, u.source)); },
    /** Renonce à la version allégée. */
    full: (u: Upload) => { aborts.current.get(u.key)?.abort(); if (u.file) drop(u.file.id); patch(u.key, { file: undefined, error: undefined, progress: 0 }); void run(u.key, u.source, true); },
    retry: (u: Upload) => { patch(u.key, { error: undefined, progress: 0 }); void run(u.key, u.source); },
    remove: (u: Upload) => { aborts.current.get(u.key)?.abort(); if (u.file) drop(u.file.id); setList((l) => l.filter((x) => x.key !== u.key)); },
    take: () => { const f = list.flatMap((u) => (u.file ? [u.file] : [])); setList((l) => l.filter((u) => u.error)); return f; },
  };
}
export const UploadList = ({ uploads }: { uploads: ReturnType<typeof useUploads> }) => uploads.list.length === 0 ? null : (
  <ul className="mb-2 flex flex-wrap gap-2" aria-label={t("Fichiers à envoyer")}>{uploads.list.map((u) => (
    <li key={u.key} className="relative flex w-64 max-w-full items-center gap-2 overflow-hidden rounded-lg border border-line bg-surface px-3 py-2 text-xs"><FileText className="h-4 w-4 shrink-0 text-link" />
      <span className="min-w-0 flex-1"><b className="block truncate font-semibold">{u.source.name}</b><span className={u.error ? "block text-red-700 dark:text-red-300" : "text-ink-muted"} role={u.error ? "alert" : undefined}>{u.error ?? (u.file ? (u.sent ? t`Allégée : ${size(u.source.size)} → ${size(u.sent.size)}` : size(u.source.size)) : t`Envoi… ${Math.round(u.progress * 100)} %`)}</span></span>
      {u.sent && u.file && !uploads.clean && <button type="button" className="font-semibold text-link hover:underline" onClick={() => uploads.full(u)}>{t("Original")}</button>}{u.error && <button type="button" onClick={() => uploads.retry(u)} aria-label={t`Réessayer ${u.source.name}`}><RotateCcw className="h-4 w-4" /></button>}<button type="button" onClick={() => uploads.remove(u)} aria-label={t`Retirer ${u.source.name}`}><X className="h-4 w-4" /></button>
      {!u.file && !u.error && <span className="absolute inset-x-0 bottom-0 h-0.5 origin-left bg-brand-500 transition-transform" style={{ transform: `scaleX(${u.progress})` }} />}</li>))}</ul>
);
const VOICE_MAX = 300, FORMATS = ["audio/mp4;codecs=mp4a.40.2", "audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus"];
export const canRecord = () => typeof MediaRecorder !== "undefined" && !!navigator.mediaDevices?.getUserMedia;
/** Message vocal : 24 kbit/s, soit moins de 200 Ko par minute. Le micro est libéré dès la fin. */
export function VoiceRecorder({ onDone, onCancel, label = t("Envoyer le message vocal") }: { onDone: (f: File) => void; onCancel: () => void; label?: string }) {
  const [seconds, setSeconds] = useState(0), [error, setError] = useState(""), rec = useRef<MediaRecorder | null>(null), keep = useRef(false), done = useRef(onDone); done.current = onDone;
  useEffect(() => {
    let stream: MediaStream | undefined, gone = false, timer: ReturnType<typeof setInterval> | undefined;
    navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }).then((s) => {
      if (gone) return s.getTracks().forEach((t) => t.stop());
      stream = s; const type = FORMATS.find((f) => MediaRecorder.isTypeSupported(f)), r = new MediaRecorder(s, { mimeType: type, audioBitsPerSecond: 24_000 }), parts: Blob[] = [], start = Date.now(); rec.current = r;
      r.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
      r.onstop = () => { clearInterval(timer); s.getTracks().forEach((t) => t.stop()); const mime = r.mimeType.split(";")[0] || "audio/webm"; if (keep.current && parts.length) done.current(new File(parts, t`Message vocal.${mime === "audio/mp4" ? "m4a" : mime === "audio/ogg" ? "ogg" : "webm"}`, { type: mime })); };
      r.start(1000); timer = setInterval(() => { const n = Math.floor((Date.now() - start) / 1000); setSeconds(n); if (n >= VOICE_MAX && r.state === "recording") { keep.current = true; r.stop(); } }, 250);
    }).catch(() => setError(t("Le micro n'est pas accessible. Autorisez-le dans votre navigateur.")));
    return () => { gone = true; clearInterval(timer); if (rec.current?.state === "recording") rec.current.stop(); else stream?.getTracks().forEach((t) => t.stop()); };
  }, []);
  return (
    <div className="flex h-[46px] items-center gap-2" role="group" aria-label={t("Message vocal")}>
      <button type="button" className="icon-btn" aria-label={t("Annuler l'enregistrement")} onClick={onCancel}><Trash2 className="h-5 w-5" /></button>
      <p className="flex flex-1 items-center gap-2 text-sm" role={error ? "alert" : "status"}>{error || <><span className="h-2.5 w-2.5 animate-pulse rounded-full bg-red-500" />{t("Enregistrement…")}{" "}<b className="tabular-nums">{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}</b></>}</p>
      <button type="button" className="btn-primary h-[46px] w-14 p-0" disabled={!!error || seconds < 1} aria-label={label} onClick={() => { keep.current = true; rec.current?.stop(); }}><SendHorizontal className="h-5 w-5" /></button>
    </div>
  );
}
export const MicButton = ({ onClick }: { onClick: () => void }) => <button type="button" className="btn-primary h-[46px] w-14 shrink-0 p-0" onClick={onClick} aria-label={t("Enregistrer un message vocal")} title={t("Enregistrer un message vocal")}><Mic className="h-5 w-5" /></button>;

/** Avec l'économiseur, l'image n'est chargée qu'au toucher. */
function Photo({ f }: { f: FileDto }) {
  const [show, setShow] = useState(() => typeof window === "undefined" || !saverOn());
  if (!show) return <button type="button" className="flex h-24 w-56 items-center justify-center gap-2 rounded-xl border border-line bg-surface-muted text-sm font-medium" aria-label={t`Afficher ${f.name}`} onClick={() => setShow(true)}><ImageIcon className="h-5 w-5 text-link" />{t`Afficher · ${size(f.size)}`}</button>;
  // eslint-disable-next-line @next/next/no-img-element
  return <a href={`/api/v1/files/${f.id}`} title={t`Télécharger ${f.name} (${size(f.size)})`} className="block overflow-hidden rounded-xl border border-line"><img src={`/api/v1/files/${f.id}?apercu`} alt={f.name} loading="lazy" className="h-48 w-auto min-w-24 max-w-full bg-surface-muted object-contain" /></a>;
}
export const FileList = ({ files, onHeard }: { files: FileDto[]; /** Un vocal a été écouté jusqu'au bout. */ onHeard?: () => void }) => files.length === 0 ? null : (
  <div className="mt-1 flex max-w-[680px] flex-wrap items-start gap-2" onClick={(e) => e.stopPropagation()}>{files.map((f) => f.audio
    ? <audio key={f.id} onEnded={onHeard} controls preload="none" src={`/api/v1/files/${f.id}?apercu`} aria-label={f.name} className="h-11 w-72 max-w-full" />
    : f.image
    ? <Photo key={f.id} f={f} />
    : <a key={f.id} href={`/api/v1/files/${f.id}`} className="flex w-72 max-w-full items-center gap-3 rounded-xl border border-line px-3 py-2.5 text-sm hover:bg-surface-muted"><span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-tint text-link"><FileText className="h-5 w-5" /></span><span className="min-w-0 flex-1"><b className="block truncate font-semibold">{f.name}</b><span className="text-xs text-ink-muted">{size(f.size)}</span></span><Download className="h-4 w-4 shrink-0 text-ink-muted" /></a>)}</div>
);

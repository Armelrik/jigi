"use client";
import Link from "next/link";
import { Archive, ArchiveRestore, Camera, HardHat, Images, MapPin, Mic, Pencil, Plus, Settings2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import useSWR from "swr";
import useSWRInfinite from "swr/infinite";
import { FileList, UploadList, VoiceRecorder, canRecord, useUploads } from "@/components/messages/attachments";
import { ReportInfo } from "@/components/messages/report-card";
import { useApp, useConversations } from "@/components/shell/context";
import { Avatar, Empty, ErrorNote, Field, Modal } from "@/components/ui";
import { FILES_PER_MESSAGE } from "@/domain/files";
import { period, type Position } from "@/domain/report";
import { api, get, message } from "@/lib/api";
import { dayLabel, time } from "@/lib/format";
import type { FieldReportDto, SiteDto } from "@/lib/types";
import { t } from "@/lib/i18n";

interface Page { reports: FieldReportDto[]; more: boolean }
const LOCATE = "jigi-position";
const locate = () => new Promise<Position>((ok, ko) => navigator.geolocation ? navigator.geolocation.getCurrentPosition(({ coords: c }) => ok({ latitude: c.latitude, longitude: c.longitude, accuracy: c.accuracy }), ko, { enableHighAccuracy: true, timeout: 15_000, maximumAge: 60_000 }) : ko(new Error()));

/** Rapports de terrain : les plus récents d'abord, par jour, avec un filtre par site. */
export function FieldScreen() {
  const { me } = useApp(), { data: convs = [] } = useConversations(), sites = useSWR<SiteDto[]>("/sites", get), [site, setSite] = useState(""), [when, setWhen] = useState(""), [problem, setProblem] = useState(false), [form, setForm] = useState(false), [manage, setManage] = useState(false), [undo, setUndo] = useState<FieldReportDto | null>(null), [error, setError] = useState("");
  const { from, to } = period(when), open = (sites.data ?? []).filter((x) => x.joined && !x.archived), places = convs.filter((c) => c.joined && c.canAnnounce);
  const list = useSWRInfinite<Page>((_, prev: Page | null) => (prev && !prev.more ? null : `/reports?${new URLSearchParams({ site, du: from?.toISOString() ?? "", au: to?.toISOString() ?? "", probleme: problem ? "1" : "", apres: prev?.reports.at(-1)?.id ?? "" })}`), get, { keepPreviousData: true });
  const reports = list.data?.flatMap((p) => p.reports) ?? [], filtered = !!site || !!when || problem, custom = /-/.test(when);
  return (
    <div className="mx-auto max-w-4xl space-y-5 p-4 md:p-8">
      <div className="flex flex-wrap items-center gap-3"><div className="mr-auto min-w-0"><h1 className="font-display text-2xl font-bold">{t("Terrain")}</h1><p className="mt-1 text-sm text-ink-muted">{t("Photos, notes vocales et position, rangées par jour et par site.")}</p></div>
        {(!!places.length || sites.data?.some((x) => x.canManage)) && <button className="btn-soft" onClick={() => setManage(true)}><Settings2 className="h-4 w-4" />{t("Gérer les sites")}</button>}{!!open.length && <button className="btn-primary" onClick={() => setForm(true)}><Plus className="h-4 w-4" />{t("Nouveau rapport")}</button>}</div>
      {!!sites.data?.length && <div className="flex flex-wrap items-end gap-3"><Field label={t("Site")}><select className="field w-52" value={site} onChange={(e) => setSite(e.target.value)}><option value="">{t("Tous les sites")}</option>{sites.data.map((x) => <option key={x.id} value={x.id}>{x.name}{x.archived ? ` (${t("archivé")})` : ""}</option>)}</select></Field>
        <Field label={t("Période")}><select className="field w-44" value={custom ? "jour" : when} onChange={(e) => setWhen(e.target.value === "jour" ? new Date(Date.now() - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 10) : e.target.value)}><option value="">{t("Toutes les dates")}</option><option value="1">{t("Aujourd'hui")}</option><option value="7">{t("7 derniers jours")}</option><option value="30">{t("30 derniers jours")}</option><option value="jour">{t("Un jour précis")}</option></select></Field>
        {custom && <Field label={t("Jour")}><input type="date" className="field" value={when} onChange={(e) => { if (e.target.value) setWhen(e.target.value); }} /></Field>}
        <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-brand-500" checked={problem} onChange={(e) => setProblem(e.target.checked)} />{t("Problèmes seulement")}</label></div>}
      <ErrorNote>{error || ((list.error || sites.error) && message(list.error || sites.error))}</ErrorNote>
      {sites.data && !sites.data.length && <div className="card"><Empty icon={HardHat} title={t("Aucun site pour l'instant")}>{places.length ? <><p>{t("Ajoutez un chantier, une boutique ou une agence. Vos collègues pourront y envoyer des photos, une note vocale et leur position.")}</p><button className="btn-primary mt-4" onClick={() => setManage(true)}><Plus className="h-4 w-4" />{t("Ajouter un site")}</button></> : t("Demandez à un responsable d'ajouter votre chantier ou votre lieu de travail.")}</Empty></div>}
      {!!sites.data?.length && list.data && !reports.length && <div className="card"><Empty icon={HardHat} title={filtered ? t("Aucun rapport trouvé") : t("Aucun rapport pour l'instant")}>{!filtered && !open.length && t("Pour envoyer un rapport, rejoignez le canal du site.")}</Empty></div>}
      {reports.map((r, i) => { const prev = reports[i - 1]; return (
        <div key={r.id}>{(!prev || dayLabel(prev.report.at) !== dayLabel(r.report.at)) && <h2 className="mb-3 mt-2 font-display text-lg font-bold first-letter:uppercase">{dayLabel(r.report.at)}</h2>}
          <article data-testid="rapport" className="card flex gap-3 p-4"><Avatar name={r.sender} id={r.senderId} /><div className="min-w-0 flex-1"><p className="mb-1.5 text-sm"><b className="font-semibold">{r.sender}</b><time className="ml-2 text-xs text-ink-muted" dateTime={r.report.at}>{time(r.report.at)}</time></p><ReportInfo r={r.report} />{r.body && <p className="whitespace-pre-wrap break-words text-[15px]">{r.body}</p>}<FileList files={r.files} />
            <p className="mt-2 flex items-center gap-4 text-xs"><Link href={`/messages/${r.conversationId}`} className="text-link hover:underline">{t`Répondre dans ${r.where}`}</Link>{r.senderId === me.membershipId && <button className="text-ink-muted hover:underline" onClick={() => setUndo(r)}>{t("Supprimer")}</button>}</p></div></article></div>); })}
      {list.data?.at(-1)?.more && <button className="btn-soft w-full" disabled={list.isValidating} onClick={() => void list.setSize(list.size + 1)}>{t("Afficher plus")}</button>}
      {form && <ReportForm sites={open} first={site} onClose={() => setForm(false)} onDone={() => { setForm(false); void list.mutate(); }} />}
      {manage && <Sites sites={(sites.data ?? []).filter((x) => x.canManage)} places={places} onClose={() => setManage(false)} onChange={() => { void sites.mutate(); void list.mutate(); }} />}
      {undo && <Modal title={t("Supprimer ce rapport ?")} onClose={() => setUndo(null)}><p className="mb-4 text-sm text-ink-muted">{t("Le texte, les photos et la position seront effacés pour tout le monde.")}</p><div className="flex justify-end gap-2"><button className="btn-soft" onClick={() => setUndo(null)}>{t("Annuler")}</button><button className="btn-danger" onClick={() => { setUndo(null); setError(""); void api(`/messages/${undo.id}`, "DELETE").then(() => list.mutate(), (e) => setError(message(e))); }}>{t("Supprimer")}</button></div></Modal>}
    </div>
  );
}

function ReportForm({ sites, first, onClose, onDone }: { sites: SiteDto[]; first: string; onClose: () => void; onDone: () => void }) {
  const [id, setId] = useState(() => (sites.some((x) => x.id === first) ? first : sites.length === 1 ? sites[0]!.id : "")), site = sites.find((x) => x.id === id), uploads = useUploads(site?.conversationId ?? "", true), camera = useRef<HTMLInputElement>(null), album = useRef<HTMLInputElement>(null);
  const [clientId] = useState(() => crypto.randomUUID()), [taken, setTaken] = useState<string | null>(null), [body, setBody] = useState(""), [problem, setProblem] = useState(false), [share, setShare] = useState(false), [voice, setVoice] = useState(false), [mic, setMic] = useState(false), [busy, setBusy] = useState(""), [error, setError] = useState(""), files = uploads.list.flatMap((u) => (u.file ? [u.file.id] : []));
  useEffect(() => { setMic(canRecord()); try { setShare(localStorage.getItem(LOCATE) === "1"); } catch { /* stockage refusé */ } }, []);
  const choose = (on: boolean) => { setShare(on); try { localStorage.setItem(LOCATE, on ? "1" : "0"); } catch { /* stockage refusé */ } };
  const add = (e: React.ChangeEvent<HTMLInputElement>) => { uploads.add(e.target.files ?? []); e.target.value = ""; };
  const send = async () => {
    setError(""); let position: Position | null = null; const at = taken ?? new Date().toISOString(); setTaken(at);
    if (share) { setBusy(t("Recherche de votre position…")); try { position = await locate(); } catch { setBusy(""); setError(t("Position introuvable. Autorisez-la dans votre navigateur, réessayez, ou décochez « Joindre ma position ».")); return; } }
    setBusy(t("Envoi…"));
    try { await api(`/sites/${id}/reports`, "POST", { clientId, body, fileIds: files, problem, takenAt: at, position }); onDone(); } catch (e) { setError(message(e)); setBusy(""); }
  };
  const tile = "flex flex-1 basis-24 flex-col items-center gap-1.5 rounded-xl border border-line px-2 py-4 text-sm font-medium hover:bg-surface-muted disabled:opacity-40", full = !site || uploads.list.length >= FILES_PER_MESSAGE;
  return <Modal title={t("Nouveau rapport")} onClose={onClose}><form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void send(); }}>
    <Field label={t("Site")} hint={site && t`Lisible par les personnes qui ont accès à ${site.where}.`}><select className="field" value={id} required disabled={uploads.list.length > 0} onChange={(e) => setId(e.target.value)}><option value="" disabled>{t("Choisissez un site")}</option>{sites.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></Field>
    <input ref={camera} type="file" accept="image/*" capture="environment" hidden aria-label={t("Prendre une photo")} onChange={add} /><input ref={album} type="file" accept="image/*" multiple hidden aria-label={t("Choisir des photos")} onChange={add} />
    {voice ? <VoiceRecorder label={t("Garder la note vocale")} onCancel={() => setVoice(false)} onDone={(f) => { uploads.add([f]); setVoice(false); }} /> : <div className="flex flex-wrap gap-2"><button type="button" className={tile} disabled={full} onClick={() => camera.current?.click()}><Camera className="h-6 w-6 text-link" />{t("Photo")}</button><button type="button" className={tile} disabled={full} onClick={() => album.current?.click()}><Images className="h-6 w-6 text-link" />{t("Galerie")}</button>{mic && <button type="button" className={tile} disabled={full} onClick={() => setVoice(true)}><Mic className="h-6 w-6 text-link" />{t("Note vocale")}</button>}</div>}
    <UploadList uploads={uploads} />
    <Field label={t("Texte (facultatif)")}><textarea className="field" rows={3} maxLength={4000} value={body} onChange={(e) => setBody(e.target.value)} /></Field>
    <label className="flex items-start gap-3 text-sm"><input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0 accent-brand-500" checked={problem} onChange={(e) => setProblem(e.target.checked)} />{t("Signaler un problème")}</label>
    <label className="flex items-start gap-3 text-sm"><input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0 accent-brand-500" checked={share} onChange={(e) => choose(e.target.checked)} /><span><span className="flex items-center gap-1.5"><MapPin className="h-4 w-4 text-link" />{t("Joindre ma position")}</span><span className="block text-xs text-ink-muted">{t("Prise une seule fois, au moment de l'envoi. Jigi ne suit pas vos déplacements.")}</span></span></label>
    <ErrorNote>{error}</ErrorNote><button className="btn-primary w-full" disabled={!!busy || !site || uploads.busy || voice || (!body.trim() && !files.length)}>{busy || (uploads.busy ? t("Préparation…") : t("Envoyer le rapport"))}</button>
  </form></Modal>;
}

function Sites({ sites, places, onClose, onChange }: { sites: SiteDto[]; places: { id: string; name: string; kind: string }[]; onClose: () => void; onChange: () => void }) {
  const [error, setError] = useState(""), [edit, setEdit] = useState("");
  const run = async (fn: () => Promise<unknown>) => { setError(""); try { await fn(); onChange(); return true; } catch (e) { setError(message(e)); return false; } };
  return <Modal title={t("Sites")} onClose={onClose}><div className="space-y-5">
    {!!places.length && <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); const el = e.currentTarget, f = new FormData(el); void run(() => api("/sites", "POST", { name: f.get("name"), conversationId: f.get("conversation") })).then((ok) => { if (ok) el.reset(); }); }}>
      <Field label={t("Nom du site")}><input className="field" name="name" required maxLength={80} placeholder={t("Chantier Ouaga 2000")} /></Field>
      <Field label={t("Canal qui reçoit les rapports")} hint={t("Ses membres peuvent envoyer des rapports et les lire. Un canal public est lisible par tout l'espace.")}><select className="field" name="conversation" required>{places.map((c) => <option key={c.id} value={c.id}>{c.kind === "CHANNEL" ? "# " : ""}{c.name}</option>)}</select></Field>
      <button className="btn-primary w-full"><Plus className="h-4 w-4" />{t("Ajouter le site")}</button></form>}
    <ErrorNote>{error}</ErrorNote>
    {!!sites.length && <ul className="divide-y divide-line border-t border-line text-sm">{sites.map((x) => <li key={x.id} className="flex items-center gap-2 py-2.5">{edit === x.id ? <form className="flex flex-1 gap-2" onSubmit={(e) => { e.preventDefault(); const name = new FormData(e.currentTarget).get("name"); void run(() => api(`/sites/${x.id}`, "PATCH", { name })).then((ok) => { if (ok) setEdit(""); }); }}><input className="field" name="name" defaultValue={x.name} required maxLength={80} autoFocus aria-label={t("Nom du site")} /><button className="btn-soft">{t("Enregistrer")}</button></form> : <><span className="min-w-0 flex-1"><b className="block truncate font-semibold">{x.name}</b><span className="text-xs text-ink-muted">{x.where}{x.archived && ` · ${t("archivé")}`}</span></span>
      <button className="icon-btn" aria-label={t`Renommer ${x.name}`} onClick={() => setEdit(x.id)}><Pencil className="h-4 w-4" /></button><button className="icon-btn" aria-label={x.archived ? t`Rouvrir ${x.name}` : t`Archiver ${x.name}`} title={x.archived ? t("Rouvrir") : t("Archiver")} onClick={() => void run(() => api(`/sites/${x.id}`, "PATCH", { archived: !x.archived }))}>{x.archived ? <ArchiveRestore className="h-4 w-4" /> : <Archive className="h-4 w-4" />}</button></>}</li>)}</ul>}
  </div></Modal>;
}

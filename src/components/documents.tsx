"use client";
import Link from "next/link";
import { Download, FileText, Folder, FolderInput, FolderOpen, FolderPlus, Pencil, Search } from "lucide-react";
import { useEffect, useState } from "react";
import useSWR from "swr";
import useSWRInfinite from "swr/infinite";
import { Empty, ErrorNote, Field, Modal } from "@/components/ui";
import { api, get, message } from "@/lib/api";
import { cn } from "@/lib/cn";
import type { FolderDto, SharedFileDto } from "@/lib/types";
import { locale, size, t } from "@/lib/i18n";

interface Page { files: SharedFileDto[]; more: boolean }
export function DocumentsScreen() {
  const [text, setText] = useState(""), [q, setQ] = useState(""), [kind, setKind] = useState(""), [folder, setFolder] = useState(""), [version, setVersion] = useState(0), [edit, setEdit] = useState<FolderDto | "new" | null>(null), [move, setMove] = useState<SharedFileDto | null>(null);
  const folders = useSWR<FolderDto[]>("/folders", get), current = folders.data?.find((f) => f.id === folder);
  useEffect(() => { const t = setTimeout(() => setQ(text.trim()), 250); return () => clearTimeout(t); }, [text]);
  // « version » change après chaque classement : aucun dossier déjà ouvert ne garde une liste périmée.
  const { data, error, size: pages, setSize, isValidating } = useSWRInfinite<Page>((i, prev: Page | null) => (prev && !prev.more ? null : `/files?${new URLSearchParams({ q, type: kind, dossier: folder, v: String(version), avant: i ? prev!.files.at(-1)!.at : "" })}`), get, { keepPreviousData: true });
  const files = data?.flatMap((p) => p.files) ?? [];
  return (
    <div className="mx-auto max-w-5xl space-y-5 p-4 md:p-8">
      <div className="flex flex-wrap items-center gap-3"><div className="mr-auto"><h1 className="font-display text-2xl font-bold">{t("Documents")}</h1><p className="mt-1 text-sm text-ink-muted">{t("Tous les fichiers échangés dans vos conversations.")}</p></div><button className="btn-soft" onClick={() => setEdit("new")}><FolderPlus className="h-4 w-4" />{t("Nouveau dossier")}</button></div>
      {!!folders.data?.length && <div className="flex flex-wrap items-center gap-2 text-sm font-medium" role="group" aria-label={t("Dossiers")}>{[{ id: "", name: t("Tous les dossiers") }, ...folders.data, { id: "aucun", name: t("Non classés") }].map((f) => <button key={f.id} aria-pressed={folder === f.id} onClick={() => setFolder(f.id)} className={cn("flex max-w-60 items-center gap-2 rounded-lg border px-3 py-1.5", folder === f.id ? "border-transparent bg-tint text-link" : "border-line text-ink-muted")}><Folder className="h-4 w-4 shrink-0" /><span className="truncate">{f.name}</span></button>)}{current?.canManage && <button className="icon-btn" aria-label={t`Modifier le dossier ${current.name}`} onClick={() => setEdit(current)}><Pencil className="h-4 w-4" /></button>}</div>}
      <div className="flex flex-wrap gap-3"><div className="relative min-w-0 flex-1 basis-60"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" /><input className="field pl-9" value={text} onChange={(e) => setText(e.target.value)} placeholder={t("Rechercher un fichier")} aria-label={t("Rechercher un fichier")} /></div>
        <div className="flex rounded-lg border border-line p-0.5 text-sm font-medium" role="group" aria-label={t("Type de fichier")}>{[["", t("Tous")], ["images", t("Images")], ["documents", t("Autres")]].map(([v, l]) => <button key={v} aria-pressed={kind === v} onClick={() => setKind(v!)} className={cn("rounded-md px-3 py-1.5", kind === v ? "bg-tint text-link" : "text-ink-muted")}>{l}</button>)}</div></div>
      <ErrorNote>{(error || folders.error) && message(error || folders.error)}</ErrorNote>
      {files.length > 0 && <ul className="card divide-y divide-line overflow-hidden">{files.map((f) => (
        <li key={f.id} data-testid="document" className="flex items-center gap-3 p-3 text-sm hover:bg-surface-muted md:px-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {f.image ? <img src={`/api/v1/files/${f.id}?apercu`} alt="" loading="lazy" className="h-11 w-11 shrink-0 rounded-lg border border-line object-cover" /> : <span className="grid h-11 w-11 shrink-0 place-items-center rounded-lg bg-tint text-link"><FileText className="h-5 w-5" /></span>}
          <span className="min-w-0 flex-1"><b className="block truncate font-semibold">{f.name}</b><span className="block truncate text-xs text-ink-muted">{f.by} · <Link href={`/messages/${f.conversationId}`} className="text-link hover:underline">{f.where}</Link> · {new Date(f.at).toLocaleDateString(locale(), { day: "numeric", month: "short", year: "numeric" })}</span></span>
          <span className="hidden text-xs text-ink-muted sm:block">{size(f.size)}</span><button className="icon-btn" aria-label={t`Classer ${f.name}`} onClick={() => setMove(f)}><FolderInput className="h-5 w-5" /></button><a className="icon-btn" href={`/api/v1/files/${f.id}`} aria-label={t`Télécharger ${f.name}`}><Download className="h-5 w-5" /></a></li>))}</ul>}
      {data && !files.length && <div className="card"><Empty icon={FolderOpen} title={q || kind || folder ? t("Aucun fichier trouvé") : t("Aucun document pour l'instant")}>{!q && !kind && !folder && t("Joignez un fichier à un message : il apparaîtra ici pour les membres de la conversation.")}</Empty></div>}
      {data?.at(-1)?.more && <button className="btn-soft w-full" disabled={isValidating} onClick={() => void setSize(pages + 1)}>{t("Afficher plus")}</button>}
      {edit && <FolderDialog folder={edit === "new" ? null : edit} onClose={() => setEdit(null)} onDone={(id) => { setEdit(null); setFolder(id); void folders.mutate(); setVersion((v) => v + 1); }} />}
      {move && <MoveDialog file={move} folders={folders.data ?? []} onClose={() => setMove(null)} onDone={() => { setMove(null); setVersion((v) => v + 1); }} />}
    </div>
  );
}

function FolderDialog({ folder, onClose, onDone }: { folder: FolderDto | null; onClose: () => void; onDone: (id: string) => void }) {
  const [error, setError] = useState(""), [busy, setBusy] = useState(false), [sure, setSure] = useState(false);
  const run = async (fn: () => Promise<string>) => { setBusy(true); setError(""); try { onDone(await fn()); } catch (e) { setError(message(e)); setBusy(false); } };
  return <Modal title={folder ? t("Modifier le dossier") : t("Nouveau dossier")} onClose={onClose}><form className="space-y-4" onSubmit={(e) => { e.preventDefault(); const name = new FormData(e.currentTarget).get("name"); void run(async () => { if (!folder) return (await api<{ id: string }>("/folders", "POST", { name })).id; await api(`/folders/${folder.id}`, "PATCH", { name }); return folder.id; }); }}>
    <Field label={t("Nom du dossier")} hint={t("Le nom est visible de tout l'espace. Les fichiers restent réservés aux membres de leur conversation.")}><input className="field" name="name" defaultValue={folder?.name} maxLength={60} required autoFocus /></Field><ErrorNote>{error}</ErrorNote><button className="btn-primary w-full" disabled={busy}>{folder ? t("Enregistrer") : t("Créer le dossier")}</button>
    {folder && <button type="button" className="btn-soft w-full" disabled={busy} onClick={() => (sure ? void run(async () => { await api(`/folders/${folder.id}`, "DELETE"); return ""; }) : setSure(true))}>{sure ? t("Confirmer : les fichiers seront gardés, non classés") : t("Supprimer le dossier")}</button>}</form></Modal>;
}
function MoveDialog({ file, folders, onClose, onDone }: { file: SharedFileDto; folders: FolderDto[]; onClose: () => void; onDone: () => void }) {
  const [error, setError] = useState("");
  return <Modal title={t("Classer le fichier")} onClose={onClose}><form className="space-y-4" onSubmit={async (e) => { e.preventDefault(); try { await api(`/files/${file.id}`, "PATCH", { folderId: new FormData(e.currentTarget).get("folder") || null }); onDone(); } catch (err) { setError(message(err)); } }}>
    <Field label={file.name}><select className="field" name="folder" defaultValue={file.folderId ?? ""}><option value="">{t("Non classé")}</option>{folders.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</select></Field>{!folders.length && <p className="text-sm text-ink-muted">{t("Aucun dossier pour l'instant : créez-en un avec « Nouveau dossier ».")}</p>}<ErrorNote>{error}</ErrorNote><button className="btn-primary w-full">{t("Classer")}</button></form></Modal>;
}

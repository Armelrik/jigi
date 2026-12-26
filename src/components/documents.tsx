"use client";
import Link from "next/link";
import { Download, FileText, FolderOpen, Search } from "lucide-react";
import { useEffect, useState } from "react";
import useSWRInfinite from "swr/infinite";
import { Empty, ErrorNote } from "@/components/ui";
import { fileSize } from "@/domain/files";
import { get, message } from "@/lib/api";
import { cn } from "@/lib/cn";
import type { SharedFileDto } from "@/lib/types";

interface Page { files: SharedFileDto[]; more: boolean }
export function DocumentsScreen() {
  const [text, setText] = useState(""), [q, setQ] = useState(""), [kind, setKind] = useState("");
  useEffect(() => { const t = setTimeout(() => setQ(text.trim()), 250); return () => clearTimeout(t); }, [text]);
  const { data, error, size, setSize, isValidating } = useSWRInfinite<Page>((i, prev: Page | null) => (prev && !prev.more ? null : `/files?${new URLSearchParams({ q, type: kind, avant: i ? prev!.files.at(-1)!.at : "" })}`), get, { keepPreviousData: true });
  const files = data?.flatMap((p) => p.files) ?? [];
  return (
    <div className="mx-auto max-w-5xl space-y-5 p-4 md:p-8">
      <div><h1 className="font-display text-2xl font-bold">Documents</h1><p className="mt-1 text-sm text-ink-muted">Tous les fichiers échangés dans vos conversations.</p></div>
      <div className="flex flex-wrap gap-3"><div className="relative min-w-0 flex-1 basis-60"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" /><input className="field pl-9" value={text} onChange={(e) => setText(e.target.value)} placeholder="Rechercher un fichier" aria-label="Rechercher un fichier" /></div>
        <div className="flex rounded-lg border border-line p-0.5 text-sm font-medium" role="group" aria-label="Type de fichier">{[["", "Tous"], ["images", "Images"], ["documents", "Autres"]].map(([v, l]) => <button key={v} aria-pressed={kind === v} onClick={() => setKind(v!)} className={cn("rounded-md px-3 py-1.5", kind === v ? "bg-tint text-link" : "text-ink-muted")}>{l}</button>)}</div></div>
      <ErrorNote>{error && message(error)}</ErrorNote>
      {files.length > 0 && <ul className="card divide-y divide-line overflow-hidden">{files.map((f) => (
        <li key={f.id} data-testid="document" className="flex items-center gap-3 p-3 text-sm hover:bg-surface-muted md:px-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {f.image ? <img src={`/api/v1/files/${f.id}?apercu`} alt="" loading="lazy" className="h-11 w-11 shrink-0 rounded-lg border border-line object-cover" /> : <span className="grid h-11 w-11 shrink-0 place-items-center rounded-lg bg-tint text-link"><FileText className="h-5 w-5" /></span>}
          <span className="min-w-0 flex-1"><b className="block truncate font-semibold">{f.name}</b><span className="block truncate text-xs text-ink-muted">{f.by} · <Link href={`/messages/${f.conversationId}`} className="text-link hover:underline">{f.where}</Link> · {new Date(f.at).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" })}</span></span>
          <span className="hidden text-xs text-ink-muted sm:block">{fileSize(f.size)}</span><a className="icon-btn" href={`/api/v1/files/${f.id}`} aria-label={`Télécharger ${f.name}`}><Download className="h-5 w-5" /></a></li>))}</ul>}
      {data && !files.length && <div className="card"><Empty icon={FolderOpen} title={q || kind ? "Aucun fichier trouvé" : "Aucun document pour l'instant"}>{!q && !kind && "Joignez un fichier à un message : il apparaîtra ici pour les membres de la conversation."}</Empty></div>}
      {data?.at(-1)?.more && <button className="btn-soft w-full" disabled={isValidating} onClick={() => void setSize(size + 1)}>Afficher plus</button>}
    </div>
  );
}

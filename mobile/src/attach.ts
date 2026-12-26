import { useRef, useState } from "react";
import { File, UploadType } from "expo-file-system";
import { randomUUID } from "expo-crypto";
import { FILES_PER_MESSAGE } from "../../src/domain/files";
import type { FileDto } from "../../src/lib/types";
import { api } from "./api";
import { t } from "@/i18n";

export interface Attachment { key: string; name: string; source: File; mime?: string; progress: number; file?: FileDto; error?: string }
/** Pièces jointes : choisies avec le sélecteur du téléphone, envoyées directement au stockage, puis rattachées au message. */
export function useAttachments(conversationId: string) {
  const [list, setList] = useState<Attachment[]>([]), dropped = useRef(new Set<string>());
  const patch = (key: string, p: Partial<Attachment>) => setList((l) => l.map((x) => (x.key === key ? { ...x, ...p } : x)));
  const forget = (id: string) => void api(`/files/${id}`, "DELETE").catch(() => {});
  const run = async (a: Attachment) => {
    let id = "";
    try {
      const r = await api<{ file: FileDto; url: string }>(`/conversations/${conversationId}/files`, "POST", { name: a.name, size: a.source.size, mime: a.mime || a.source.type || "application/octet-stream" }); id = r.file.id;
      const sent = await a.source.upload(r.url, { httpMethod: "PUT", uploadType: UploadType.BINARY_CONTENT, headers: { "content-type": "application/octet-stream" }, onProgress: (p) => patch(a.key, { progress: p.totalBytes > 0 ? p.bytesSent / p.totalBytes : 0 }) });
      if (sent.status >= 300) throw new Error(t("L'envoi a été refusé. Réessayez."));
      const file = await api<FileDto>(`/files/${id}`, "POST");
      if (dropped.current.has(a.key)) forget(id); else patch(a.key, { file, progress: 1 });
    } catch (e) { if (id) forget(id); patch(a.key, { error: (e as Error).message || t("L'envoi a échoué.") }); }
  };
  return {
    list, busy: list.some((x) => !x.file && !x.error),
    pick: async () => {
      const r = await File.pickFileAsync({ multipleFiles: true });
      if (r.canceled) return;
      const next = r.result.slice(0, FILES_PER_MESSAGE - list.length).map((source): Attachment => ({ key: randomUUID(), name: source.name, source, progress: 0 }));
      setList((l) => [...l, ...next]); next.forEach((a) => void run(a));
    },
    /** Enregistrement vocal, même envoi que les autres fichiers. */
    voice: (source: File) => { const a: Attachment = { key: randomUUID(), name: t("Message vocal.m4a"), source, mime: "audio/mp4", progress: 0 }; setList((l) => [...l, a]); void run(a); },
    retry: (a: Attachment) => { patch(a.key, { error: undefined, progress: 0 }); void run(a); },
    remove: (a: Attachment) => { dropped.current.add(a.key); if (a.file) forget(a.file.id); setList((l) => l.filter((x) => x.key !== a.key)); },
    /** Fichiers prêts à partir avec le message ; ceux en échec restent affichés. */
    take: () => { const f = list.flatMap((x) => (x.file ? [x.file] : [])); setList((l) => l.filter((x) => x.error)); return f; },
  };
}

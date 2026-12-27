"use client";
import { useRef, useState } from "react";
import { Camera } from "lucide-react";
import { ErrorNote } from "@/components/ui";
import { api, message } from "@/lib/api";
import { shrink } from "@/lib/picture";
import { t } from "@/lib/i18n";

export function PictureField({ kind, path, has, hint, onChange, children }: { kind: "photo" | "logo"; path: string; has: boolean; hint: string; onChange: () => void; children: React.ReactNode }) {
  const input = useRef<HTMLInputElement>(null), [busy, setBusy] = useState(false), [error, setError] = useState(""), photo = kind === "photo";
  const act = async (fn: () => Promise<unknown>) => { setBusy(true); setError(""); try { await fn(); onChange(); } catch (e) { setError(message(e)); } setBusy(false); };
  return (
    <div className="space-y-2"><div className="flex flex-wrap items-center gap-4">{children}
      <div className="min-w-0 flex-1 basis-52"><div className="flex flex-wrap gap-2">
        <button type="button" className="btn-soft px-3 py-1.5 text-sm" disabled={busy} onClick={() => input.current?.click()}><Camera className="h-4 w-4" />{photo ? (has ? t("Changer la photo") : t("Ajouter une photo")) : has ? t("Changer le logo") : t("Ajouter un logo")}</button>
        {has && <button type="button" className="btn px-3 py-1.5 text-sm hover:bg-surface-muted" disabled={busy} onClick={() => void act(() => api(path, "DELETE"))}>{photo ? t("Retirer la photo") : t("Retirer le logo")}</button>}
      </div><p className="mt-1.5 text-xs text-ink-muted">{hint}</p></div></div>
      <input ref={input} type="file" accept="image/*" hidden aria-label={photo ? t("Photo de profil") : t("Logo de l'entreprise")} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void act(async () => api(path, "PUT", { data: await shrink(f, kind) })); }} />
      <ErrorNote>{error}</ErrorNote></div>
  );
}

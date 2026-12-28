"use client";
import { useState } from "react";
import { BarChart3, Plus, X } from "lucide-react";
import { ErrorNote, Field, Modal } from "@/components/ui";
import { api, message as errorText } from "@/lib/api";
import { cn } from "@/lib/cn";
import type { MessageDto } from "@/lib/types";
import { t } from "@/lib/i18n";

export function PollCard({ m, canVote, canClose, names, act }: { m: MessageDto; canVote: boolean; canClose: boolean; names: (ids: string[]) => string; act: (fn: () => Promise<unknown>) => Promise<void> }) {
  const p = m.poll!, [busy, setBusy] = useState(false), open = canVote && !p.closed, best = Math.max(...p.options.map((o) => o.votes));
  const run = async (path: string, body?: unknown) => { setBusy(true); await act(() => api(`/messages/${m.id}/${path}`, "POST", body ?? {})); setBusy(false); };
  const choose = (id: string) => run("vote", { optionIds: p.mine.includes(id) ? p.mine.filter((x) => x !== id) : p.multiple ? [...p.mine, id] : [id] });
  return (
    <div data-testid="poll" onClick={(e) => e.stopPropagation()} className="w-full max-w-md rounded-2xl border border-line p-4">
      <p className="flex items-start gap-2 font-semibold"><BarChart3 className="mt-0.5 h-5 w-5 shrink-0 text-link" /><span className="min-w-0 break-words">{m.body}</span></p>
      <p className="mb-3 mt-1 text-xs text-ink-muted">{p.multiple ? t("Plusieurs réponses possibles") : t("Une seule réponse")}{p.anonymous && ` · ${t("vote anonyme")}`}</p>
      <div className="space-y-2">{p.options.map((o) => { const mine = p.mine.includes(o.id), share = p.voters ? Math.round((o.votes / p.voters) * 100) : 0; return (
        <button key={o.id} type="button" role={p.multiple ? "checkbox" : "radio"} aria-checked={mine} aria-label={`${o.label} : ${o.votes}`} disabled={!open || busy} title={o.by?.length ? names(o.by) : undefined} onClick={() => choose(o.id)}
          className={cn("relative block w-full overflow-hidden rounded-lg border px-3 py-2 text-left text-sm disabled:cursor-default", mine ? "border-brand-400" : "border-line", open && "hover:border-brand-400")}>
          <span className="absolute inset-y-0 left-0 bg-tint transition-all" style={{ width: `${share}%` }} />
          <span className="relative flex items-center gap-2"><span className={cn("grid h-4 w-4 shrink-0 place-items-center border-2", p.multiple ? "rounded" : "rounded-full", mine ? "border-brand-500 bg-brand-500" : "border-ink-muted")}>{mine && <span className="h-1.5 w-1.5 rounded-full bg-white" />}</span><span className={cn("min-w-0 flex-1 break-words", p.closed && o.votes === best && best > 0 && "font-semibold")}>{o.label}</span><span className="tabular-nums text-ink-muted">{o.votes}</span></span>
          {!!o.by?.length && <span className="relative mt-0.5 block truncate pl-6 text-xs text-ink-muted">{names(o.by)}</span>}
        </button>); })}</div>
      <p className="mt-3 flex items-center justify-between gap-3 text-xs text-ink-muted"><span>{t`${p.voters} votant${p.voters > 1 ? "s" : ""}`}{p.closed && ` · ${t("sondage terminé")}`}</span>{canClose && !p.closed && <button type="button" className="font-semibold text-link hover:underline" disabled={busy} onClick={() => run("close")}>{t("Terminer le sondage")}</button>}</p>
    </div>
  );
}

export function PollDialog({ conversationId, onClose, onDone }: { conversationId: string; onClose: () => void; onDone: () => void }) {
  const [options, setOptions] = useState(["", ""]), [error, setError] = useState(""), [busy, setBusy] = useState(false), [clientId] = useState(() => crypto.randomUUID());
  return (
    <Modal title={t("Créer un sondage")} onClose={onClose}><form className="space-y-4" onSubmit={async (e) => {
      e.preventDefault(); setBusy(true); setError(""); const f = new FormData(e.currentTarget);
      try { await api(`/conversations/${conversationId}/polls`, "POST", { clientId, question: String(f.get("question")), options: options.map((o) => o.trim()).filter(Boolean), multiple: f.has("multiple"), anonymous: f.has("anonymous") }); onDone(); onClose(); } catch (err) { setError(errorText(err)); setBusy(false); }
    }}>
      <Field label={t("Question")}><input name="question" className="field" required maxLength={300} autoFocus /></Field>
      <fieldset className="space-y-2"><legend className="mb-1.5 text-sm font-medium">{t("Réponses")}</legend>{options.map((o, i) => <div key={i} className="flex gap-2"><input className="field" value={o} maxLength={120} required={i < 2} aria-label={t`Réponse ${i + 1}`} placeholder={t`Réponse ${i + 1}`} onChange={(e) => setOptions(options.map((x, k) => (k === i ? e.target.value : x)))} />{options.length > 2 && <button type="button" className="icon-btn" aria-label={t`Retirer la réponse ${i + 1}`} onClick={() => setOptions(options.filter((_, k) => k !== i))}><X className="h-4 w-4" /></button>}</div>)}
        {options.length < 10 && <button type="button" className="btn-soft py-1.5 text-xs" onClick={() => setOptions([...options, ""])}><Plus className="h-4 w-4" />{t("Ajouter une réponse")}</button>}</fieldset>
      <label className="flex items-center gap-3 text-sm"><input name="multiple" type="checkbox" className="h-4 w-4" />{t("Plusieurs réponses possibles")}</label>
      <label className="flex items-center gap-3 text-sm"><input name="anonymous" type="checkbox" className="h-4 w-4" />{t("Vote anonyme : personne ne voit qui a répondu quoi")}</label>
      <ErrorNote>{error}</ErrorNote><button className="btn-primary w-full" disabled={busy}>{t("Publier le sondage")}</button>
    </form></Modal>
  );
}

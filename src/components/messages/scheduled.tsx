"use client";
import { useState } from "react";
import useSWR from "swr";
import { Clock } from "lucide-react";
import { ErrorNote, Field, Modal } from "@/components/ui";
import { plainText } from "@/domain/text";
import { api, get, message as errorText } from "@/lib/api";
import { dayLabel, localInput, time } from "@/lib/format";
import type { ScheduledDto } from "@/lib/types";
import { t } from "@/lib/i18n";

export const useScheduled = (id: string) => useSWR<ScheduledDto[]>(`/conversations/${id}/scheduled`, get, { refreshInterval: (d) => (d?.length ? 20_000 : 0) });
const at = (days: number, hour: number) => { const d = new Date(); d.setDate(d.getDate() + days); d.setHours(hour, 0, 0, 0); return d; };

/** `text` : brouillon du champ, avec les mentions déjà converties. */
export function ScheduleDialog({ conversationId, text, onClose, onDone }: { conversationId: string; text: string; onClose: () => void; onDone: () => void }) {
  const [when, setWhen] = useState(() => localInput(at(1, 8))), [body, setBody] = useState(plainText(text)), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const quick = [[t("Dans une heure"), new Date(Date.now() + 3_600_000)], [t("Demain à 8 h"), at(1, 8)], [t("Lundi à 8 h"), at(((8 - new Date().getDay()) % 7) || 7, 8)]] as const;
  return (
    <Modal title={t("Programmer l'envoi")} onClose={onClose}><form className="space-y-4" onSubmit={async (e) => {
      e.preventDefault(); setBusy(true); setError("");
      try { await api(`/conversations/${conversationId}/scheduled`, "POST", { body: body === plainText(text) ? text : body, sendAt: new Date(when).toISOString() }); onDone(); onClose(); } catch (err) { setError(err instanceof RangeError ? t("Date invalide.") : errorText(err)); setBusy(false); }
    }}>
      <Field label={t("Message")}><textarea className="field" rows={3} required maxLength={8000} value={body} onChange={(e) => setBody(e.target.value)} autoFocus={!text} /></Field>
      <Field label={t("Date et heure")}><input type="datetime-local" className="field" required value={when} onChange={(e) => setWhen(e.target.value)} /></Field>
      <div className="flex flex-wrap gap-2">{quick.map(([label, d]) => <button key={label} type="button" className="btn-soft px-2.5 py-1.5 text-xs" onClick={() => setWhen(localInput(d))}>{label}</button>)}</div>
      <p className="text-xs text-ink-muted">{t("Le message part à l'heure choisie, ou dès que quelqu'un de votre espace ouvre Jigi ensuite.")}</p>
      <ErrorNote>{error}</ErrorNote><button className="btn-primary w-full" disabled={busy}>{t("Programmer")}</button>
    </form></Modal>
  );
}

export function ScheduledBar({ id, act, onEdit }: { id: string; act: (fn: () => Promise<unknown>) => Promise<void>; onEdit: (body: string) => void }) {
  const { data = [], mutate } = useScheduled(id), [open, setOpen] = useState(false), run = (fn: () => Promise<unknown>) => act(fn).then(() => mutate());
  if (!data.length) return null;
  return (<>
    <button className="flex items-center gap-1.5 text-xs font-semibold text-link hover:underline" onClick={() => setOpen(true)}><Clock className="h-3.5 w-3.5" />{t`${data.length} message${data.length > 1 ? "s" : ""} programmé${data.length > 1 ? "s" : ""}`}</button>
    {open && <Modal title={t("Messages programmés")} onClose={() => setOpen(false)}><ul className="space-y-3">{data.map((m) => <li key={m.id} className="card p-3 text-sm"><p className="text-xs font-semibold text-ink-muted">{dayLabel(m.sendAt)} · {time(m.sendAt)}</p>{m.failed && <p className="mt-1 text-xs text-red-700 dark:text-red-300">{t("Non envoyé : vous n'aviez plus accès à la conversation.")}</p>}<p className="mt-1 whitespace-pre-wrap break-words">{plainText(m.body)}</p>
      <div className="mt-2 flex flex-wrap gap-3 text-xs font-semibold text-link"><button onClick={() => run(() => api(`/scheduled/${m.id}`, "POST", {}))}>{t("Envoyer maintenant")}</button><button onClick={() => { setOpen(false); void run(async () => { await api(`/scheduled/${m.id}`, "DELETE"); onEdit(plainText(m.body)); }); }}>{t("Modifier")}</button><button className="text-red-700 dark:text-red-300" onClick={() => run(() => api(`/scheduled/${m.id}`, "DELETE"))}>{t("Annuler l'envoi")}</button></div></li>)}</ul></Modal>}
  </>);
}

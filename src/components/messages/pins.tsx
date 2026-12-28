"use client";
import { useEffect, useState } from "react";
import useSWR from "swr";
import { Pin, PinOff } from "lucide-react";
import { ErrorNote, Modal } from "@/components/ui";
import { plainText } from "@/domain/text";
import { api, get, message as errorText } from "@/lib/api";
import { dayLabel, time } from "@/lib/format";
import type { MessageDto } from "@/lib/types";
import { t } from "@/lib/i18n";
import { FileList } from "./attachments";

const summary = (m: MessageDto) => plainText(m.body) || m.files[0]?.name || "";
/** Bandeau des messages épinglés. `mark` change dès qu'une épingle bouge dans le fil. */
export function Pins({ id, mark, joined, act }: { id: string; mark: string; joined: boolean; act: (fn: () => Promise<unknown>) => Promise<void> }) {
  const { data = [], error, mutate } = useSWR<MessageDto[]>(`/conversations/${id}/pins`, get), [open, setOpen] = useState(false);
  useEffect(() => { void mutate(); }, [mark, mutate]);
  if (!data.length) return null;
  return (<>
    <button className="flex w-full shrink-0 items-center gap-2 border-b border-line bg-surface-muted px-4 py-2 text-left text-sm md:px-6" onClick={() => setOpen(true)} aria-label={t`Messages épinglés (${data.length})`}><Pin className="h-4 w-4 shrink-0 text-link" /><span className="min-w-0 flex-1 truncate"><b className="font-semibold">{data[0]!.senderName}</b> {summary(data[0]!)}</span>{data.length > 1 && <span className="text-xs text-ink-muted">+{data.length - 1}</span>}</button>
    {open && <Modal title={t`Messages épinglés (${data.length})`} onClose={() => setOpen(false)}><ErrorNote>{error && errorText(error)}</ErrorNote><ul className="space-y-3">{data.map((m) => <li key={m.id} className="card flex items-start gap-2 p-3 text-sm"><div className="min-w-0 flex-1"><p className="text-xs text-ink-muted"><b className="text-ink">{m.senderName}</b> · {dayLabel(m.createdAt)} · {time(m.createdAt)}</p><p className="mt-1 whitespace-pre-wrap break-words">{plainText(m.body)}</p><FileList files={m.files} /></div>{joined && <button className="icon-btn" aria-label={t("Détacher")} title={t("Détacher")} onClick={() => void act(() => api(`/messages/${m.id}/pin`, "POST", { pinned: false })).then(() => mutate())}><PinOff className="h-4 w-4" /></button>}</li>)}</ul></Modal>}
  </>);
}

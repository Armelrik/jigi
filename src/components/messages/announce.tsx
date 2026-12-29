"use client";
import Link from "next/link";
import { useState } from "react";
import useSWR, { mutate } from "swr";
import { Check, CheckCheck, Megaphone } from "lucide-react";
import { api, get } from "@/lib/api";
import { dayLabel, time } from "@/lib/format";
import type { MessageDto, PendingAnnouncementDto } from "@/lib/types";
import { t } from "@/lib/i18n";

type Act = (fn: () => Promise<unknown>) => Promise<void>;
export const confirmAnnouncement = async (id: string) => { await api(`/messages/${id}/confirm`, "POST", {}); await mutate("/announcements"); };

/** Suivi sous une annonce : bouton pour les membres ; noms pour l'auteur et les responsables. */
export function AnnounceStatus({ m, own, joined, names, act }: { m: MessageDto; own: boolean; joined: boolean; names: (ids: string[]) => string; act: Act }) {
  const a = m.announce!, [busy, setBusy] = useState(false), voice = m.files.some((f) => f.audio);
  return (
    <div className="mt-2 max-w-[680px] space-y-2 text-xs text-ink-muted" onClick={(e) => e.stopPropagation()}>
      {!own && joined && (a.mine ? <p className="flex items-center gap-1.5 font-medium text-accent-600 dark:text-accent-400"><CheckCheck className="h-4 w-4" />{t("Vous avez confirmé")}</p>
        : <div className="flex flex-wrap items-center gap-3"><button className="btn-primary px-3 py-2 text-sm" disabled={busy} onClick={async () => { setBusy(true); await act(() => confirmAnnouncement(m.id)); setBusy(false); }}><Check className="h-4 w-4" />{t("J'ai bien reçu")}</button><span>{voice ? t("Ou écoutez le message jusqu'au bout.") : t("L'auteur et les responsables verront votre nom.")}</span></div>)}
      <p>{t`${a.done} sur ${a.total} ont confirmé`}</p>
      {a.waiting && a.confirmed && a.total > 0 && <details><summary className="cursor-pointer font-medium text-link">{t("Voir qui a confirmé")}</summary>
        <dl className="mt-2 space-y-2 rounded-lg bg-surface-muted p-3 text-sm text-ink">{!!a.waiting.length && <div><dt className="font-semibold">{t`En attente (${a.waiting.length})`}</dt><dd>{names(a.waiting)}</dd></div>}{!!a.confirmed.length && <div><dt className="font-semibold">{t`Confirmé (${a.confirmed.length})`}</dt><dd>{names(a.confirmed)}</dd></div>}</dl></details>}
    </div>
  );
}
/** Accueil : les annonces que la personne n'a pas encore confirmées. */
export function PendingAnnouncements() {
  const { data = [] } = useSWR<PendingAnnouncementDto[]>("/announcements", get, { refreshInterval: 60_000 });
  return <>{data.map((a) => <Link key={a.id} href={`/messages/${a.conversationId}`} data-testid="annonce" className="card flex items-center gap-4 border-amber-500/50 p-4 hover:bg-surface-muted"><span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-amber-500/15 text-amber-700 dark:text-amber-300"><Megaphone className="h-5 w-5" /></span><span className="min-w-0 flex-1"><b className="block font-semibold">{t`Annonce de ${a.sender}`}</b><span className="block truncate text-sm text-ink-muted">{a.excerpt || (a.voice ? t("Message vocal") : t("Fichier"))}</span><span className="text-xs text-ink-muted">{a.where} · {dayLabel(a.at)} {time(a.at)}</span></span><span className="btn-soft px-3 py-2">{t("Voir")}</span></Link>)}</>;
}

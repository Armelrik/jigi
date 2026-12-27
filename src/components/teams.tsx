"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import useSWR from "swr";
import { ArrowLeft, CalendarDays, CalendarPlus, Download, FileText, Lock, LogOut, Pencil, Plus, Star, Trash2, UserMinus, UserPlus, UsersRound } from "lucide-react";
import { MeetingCard, ScheduleDialog } from "@/components/meetings";
import { useApp, useConversations, useMeetings, usePeople, useTeams } from "@/components/shell/context";
import { Avatar, Badge, Empty, ErrorNote, Field, Modal } from "@/components/ui";
import { can } from "@/domain/roles";
import { api, get, message } from "@/lib/api";
import { cn } from "@/lib/cn";
import type { SharedFileDto, TeamDto } from "@/lib/types";
import { size, t } from "@/lib/i18n";

const count = (n: number) => (n > 1 ? t`${n} membres` : t("1 membre"));
export function TeamsScreen() {
  const { me } = useApp(), { data, error, mutate } = useTeams(), [creating, setCreating] = useState(false), router = useRouter(), mine = data?.filter((x) => x.mine) ?? [], others = data?.filter((x) => !x.mine) ?? [];
  const grid = (list: TeamDto[]) => <div className="grid gap-3 sm:grid-cols-2">{list.map((x) => <Link key={x.id} href={`/equipes/${x.id}`} className="card flex items-center gap-4 p-4 hover:bg-surface-muted"><span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-tint text-link"><UsersRound className="h-5 w-5" /></span><span className="min-w-0 flex-1"><b className="block truncate font-semibold">{x.name}</b><span className="block truncate text-sm text-ink-muted">{x.description || count(x.members.length)}</span></span><span className="flex -space-x-2">{x.members.slice(0, 4).map((m) => <span key={m.id} className="rounded-full ring-2 ring-surface"><Avatar name={m.name} id={m.id} size={28} /></span>)}</span></Link>)}</div>;
  return (
    <div className="mx-auto max-w-4xl space-y-6 p-4 md:p-8">
      <div className="flex flex-wrap items-center gap-3"><h1 className="mr-auto font-display text-2xl font-bold">{t("Équipes")}</h1>{can(me.role, "teams.create") && <button className="btn-primary" onClick={() => setCreating(true)}><Plus className="h-4 w-4" />{t("Nouvelle équipe")}</button>}</div>
      <ErrorNote>{error && message(error)}</ErrorNote>
      {mine.length > 0 && <section><h2 className="mb-3 text-sm font-semibold text-ink-muted">{t("Mes équipes")}</h2>{grid(mine)}</section>}
      {others.length > 0 && <section><h2 className="mb-3 text-sm font-semibold text-ink-muted">{t("Autres équipes de l'espace")}</h2>{grid(others)}</section>}
      {data && !data.length && <div className="card"><Empty icon={UsersRound} title={t("Aucune équipe pour l'instant")}>{can(me.role, "teams.create") ? t("Regroupez vos collègues par service ou par projet : canaux, réunions et fichiers au même endroit.") : t("Un responsable ou un administrateur peut en créer une.")}</Empty></div>}
      {creating && <TeamDialog onClose={() => setCreating(false)} onDone={(id) => { void mutate(); router.push(`/equipes/${id}`); }} />}
    </div>
  );
}

function Pick({ except, value, onChange }: { except: string[]; value: string[]; onChange: (v: string[]) => void }) {
  const { data: people = [] } = usePeople(), list = people.filter((p) => !except.includes(p.id));
  if (!list.length) return <p className="text-sm text-ink-muted">{t("Tous les membres de l'espace y sont déjà.")}</p>;
  return <fieldset><legend className="mb-1.5 text-sm font-medium">{t("Ajouter des membres")}</legend><div className="max-h-52 space-y-1 overflow-y-auto rounded-lg border border-line p-2">{list.map((p) => <label key={p.id} className="flex items-center gap-3 rounded-md px-2 py-1.5 text-sm hover:bg-surface-muted"><input type="checkbox" className="h-4 w-4" checked={value.includes(p.id)} onChange={(e) => onChange(e.target.checked ? [...value, p.id] : value.filter((x) => x !== p.id))} />{p.name}</label>)}</div></fieldset>;
}
function TeamDialog({ team, onClose, onDone }: { team?: TeamDto; onClose: () => void; onDone: (id: string) => void }) {
  const { me } = useApp(), [name, setName] = useState(team?.name ?? ""), [description, setDescription] = useState(team?.description ?? ""), [picked, setPicked] = useState<string[]>([]), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  return (
    <Modal title={team ? t("Modifier l'équipe") : t("Nouvelle équipe")} onClose={onClose}><form className="space-y-4" onSubmit={async (e) => { e.preventDefault(); setBusy(true); setError(""); try { const r = await api<{ id?: string }>(team ? `/teams/${team.id}` : "/teams", team ? "PATCH" : "POST", { name, description, ...(team ? {} : { memberIds: picked }) }); onDone(r.id ?? team!.id); } catch (x) { setError(message(x)); setBusy(false); } }}>
      <Field label={t("Nom de l'équipe")} hint={t("Le nom et les membres sont visibles de tout l'espace ; les messages et fichiers, seulement de l'équipe.")}><input className="field" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} required autoFocus /></Field>
      <Field label={t("Description (facultatif)")}><input className="field" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={300} /></Field>
      {!team && <Pick except={[me.membershipId]} value={picked} onChange={setPicked} />}
      <ErrorNote>{error}</ErrorNote><button className="btn-primary w-full" disabled={busy}>{team ? t("Enregistrer") : t("Créer l'équipe")}</button>
    </form></Modal>
  );
}

export function TeamScreen({ id }: { id: string }) {
  const { me } = useApp(), router = useRouter(), teams = useTeams(), team = teams.data?.find((x) => x.id === id), convs = useConversations(), meetings = useMeetings(), { data: people = [] } = usePeople(), files = useSWR<{ files: SharedFileDto[] }>(team?.mine ? `/files?equipe=${id}` : null, get);
  const [dialog, setDialog] = useState<"edit" | "add" | "channel" | "plan" | null>(null), [picked, setPicked] = useState<string[]>([]), [name, setName] = useState(""), [error, setError] = useState("");
  const close = () => { setDialog(null); setPicked([]); setName(""); setError(""); }, reload = () => { void teams.mutate(); void convs.mutate(); void meetings.mutate(); };
  const act = async (fn: () => Promise<unknown>, then?: () => void) => { setError(""); try { await fn(); reload(); then?.(); } catch (e) { setError(message(e)); } };
  const channels = (convs.data ?? []).filter((c) => c.teamId === id).sort((a, b) => a.name.localeCompare(b.name)), next = (meetings.data ?? []).filter((m) => m.teamId === id);
  if (!team) return <div className="mx-auto max-w-4xl p-4 md:p-8"><Link href="/equipes" className="inline-flex items-center gap-1.5 text-sm font-medium text-link hover:underline"><ArrowLeft className="h-4 w-4" />{t("Équipes")}</Link>{teams.data && <div className="card mt-4"><Empty icon={UsersRound} title={t("Équipe introuvable")} /></div>}</div>;
  const h = "flex items-center gap-2 font-display text-lg font-bold";
  return (
    <div className="mx-auto max-w-5xl space-y-8 p-4 md:p-8">
      <div><Link href="/equipes" className="mb-3 inline-flex items-center gap-1.5 text-sm font-medium text-link hover:underline"><ArrowLeft className="h-4 w-4" />{t("Équipes")}</Link>
        <div className="flex flex-wrap items-center gap-2"><div className="mr-auto min-w-0"><h1 className="break-words font-display text-2xl font-bold">{team.name}</h1>{team.description && <p className="text-sm text-ink-muted">{team.description}</p>}</div>{team.canManage && <button className="btn-soft" onClick={() => setDialog("edit")}><Pencil className="h-4 w-4" />{t("Modifier")}</button>}{team.mine && <button className="btn-primary" onClick={() => setDialog("plan")}><CalendarPlus className="h-4 w-4" />{t("Réunir l'équipe")}</button>}</div></div>
      {!dialog && <ErrorNote>{error}</ErrorNote>}
      <div className="grid items-start gap-8 lg:grid-cols-[3fr_2fr]">
        {team.mine ? <div className="space-y-8">
          <section><div className="mb-3 flex items-center justify-between"><h2 className={h}>{t("Canaux")}</h2><button className="btn-soft px-3 py-1.5 text-sm" onClick={() => setDialog("channel")}><Plus className="h-4 w-4" />{t("Nouveau canal")}</button></div><div className="card divide-y divide-line">{channels.map((c) => <Link key={c.id} href={`/messages/${c.id}`} className={cn("flex items-center gap-3 p-3.5 text-sm hover:bg-surface-muted", c.unread > 0 && "font-semibold")}><Lock className="h-4 w-4 text-ink-muted" /><span className="min-w-0 flex-1 truncate">{c.name}</span><Badge n={c.unread} strong={c.mentions > 0} /></Link>)}{convs.data && !channels.length && <p className="p-4 text-sm text-ink-muted">{t("Aucun canal dans cette équipe.")}</p>}</div></section>
          <section><h2 className={cn(h, "mb-3")}>{t("Réunions à venir")}</h2><div className="space-y-3">{next.map((m) => <MeetingCard key={m.id} m={m} full onChange={() => void meetings.mutate()} />)}{meetings.data && !next.length && <div className="card"><Empty icon={CalendarDays} title={t("Rien de prévu")} /></div>}</div></section>
          <section><h2 className={cn(h, "mb-3")}>{t("Fichiers récents")}</h2><ul className="card divide-y divide-line">{files.data?.files.slice(0, 8).map((f) => <li key={f.id} className="flex items-center gap-3 p-3 text-sm"><FileText className="h-5 w-5 shrink-0 text-link" /><span className="min-w-0 flex-1"><b className="block truncate font-medium">{f.name}</b><span className="block truncate text-xs text-ink-muted">{f.by} · {f.where} · {size(f.size)}</span></span><a className="icon-btn" href={`/api/v1/files/${f.id}`} aria-label={t`Télécharger ${f.name}`}><Download className="h-5 w-5" /></a></li>)}{files.data && !files.data.files.length && <li className="p-4 text-sm text-ink-muted">{t("Les fichiers joints dans les canaux de l'équipe apparaîtront ici.")}</li>}</ul></section>
        </div> : <div className="card"><Empty icon={Lock} title={t("Réservé à l'équipe")}>{t("Demandez à un responsable de l'équipe de vous ajouter pour voir ses canaux, ses réunions et ses fichiers.")}</Empty></div>}
        <section><div className="mb-3 flex items-center justify-between"><h2 className={h}>{count(team.members.length)}</h2>{team.canManage && <button className="btn-soft px-3 py-1.5 text-sm" onClick={() => setDialog("add")}><UserPlus className="h-4 w-4" />{t("Ajouter")}</button>}</div>
          <ul className="card divide-y divide-line">{team.members.map((m) => <li key={m.id} data-testid="membre" className="flex items-center gap-3 p-3 text-sm"><Avatar name={m.name} id={m.id} presence={people.find((p) => p.id === m.id)?.presence} size={36} /><span className="min-w-0 flex-1"><span className="block truncate font-medium">{m.name}</span>{m.lead && <span className="text-xs text-ink-muted">{t("Responsable de l'équipe")}</span>}</span>
            {team.canManage && <button className={cn("icon-btn", m.lead && "text-link")} aria-pressed={m.lead} aria-label={t`${m.name} : responsable de l'équipe`} title={t("Responsable de l'équipe")} onClick={() => void act(() => api(`/teams/${id}/members`, "PATCH", { memberId: m.id, lead: !m.lead }))}><Star className={cn("h-4 w-4", m.lead && "fill-current")} /></button>}
            {team.canManage && m.id !== me.membershipId && <button className="icon-btn" aria-label={t`Retirer ${m.name} de l'équipe`} onClick={() => { if (confirm(t`Retirer ${m.name} de l'équipe ? Cette personne perdra aussitôt l'accès à ses canaux et à ses réunions à venir.`)) void act(() => api(`/teams/${id}/members?memberId=${m.id}`, "DELETE")); }}><UserMinus className="h-4 w-4" /></button>}</li>)}</ul>
          <div className="mt-3 flex flex-wrap gap-2">{team.mine && <button className="btn text-sm hover:bg-surface-muted" onClick={() => { if (confirm(t("Quitter cette équipe ? Vous perdrez l'accès à ses canaux et à ses réunions à venir."))) void act(() => api(`/teams/${id}/members`, "DELETE")); }}><LogOut className="h-4 w-4" />{t("Quitter l'équipe")}</button>}{team.canManage && <button className="btn text-sm text-red-700 hover:bg-red-500/10 dark:text-red-300" onClick={() => { if (confirm(t("Supprimer cette équipe ? Ses canaux et ses réunions restent, avec les mêmes personnes."))) void act(() => api(`/teams/${id}`, "DELETE"), () => router.push("/equipes")); }}><Trash2 className="h-4 w-4" />{t("Supprimer l'équipe")}</button>}</div></section>
      </div>
      {dialog === "edit" && <TeamDialog team={team} onClose={close} onDone={() => { close(); reload(); }} />}
      {dialog === "plan" && <ScheduleDialog team={team.id} onClose={close} onDone={() => void meetings.mutate()} />}
      {dialog === "add" && <Modal title={t`Ajouter à ${team.name}`} onClose={close}><div className="space-y-4"><Pick except={team.members.map((m) => m.id)} value={picked} onChange={setPicked} /><p className="text-xs text-ink-muted">{t("Ils verront aussi les anciens messages des canaux de l'équipe.")}</p><ErrorNote>{error}</ErrorNote><button className="btn-primary w-full" disabled={!picked.length} onClick={() => void act(() => api(`/teams/${id}/members`, "POST", { memberIds: picked }), close)}>{t("Ajouter")}</button></div></Modal>}
      {dialog === "channel" && <Modal title={t("Nouveau canal")} onClose={close}><form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void act(() => api("/conversations", "POST", { kind: "CHANNEL", name, teamId: id }), close); }}><Field label={t("Nom du canal")} hint={t("Ouvert à toute l'équipe, et à elle seule.")}><input className="field" value={name} onChange={(e) => setName(e.target.value)} required autoFocus /></Field><ErrorNote>{error}</ErrorNote><button className="btn-primary w-full">{t("Créer le canal")}</button></form></Modal>}
    </div>
  );
}

"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import useSWR from "swr";
import { Copy, MessageCircle, MoreVertical, Search, UserPlus } from "lucide-react";
import { Avatar, ErrorNote, Field, Modal, PRESENCE } from "@/components/ui";
import { useApp, usePeople } from "@/components/shell/context";
import { ROLE_LABEL, assignableRoles, can, canManageMember, type Role } from "@/domain/roles";
import { api, get, message } from "@/lib/api";
import type { Person } from "@/lib/types";
import { locale, t } from "@/lib/i18n";

export function ContactsScreen() {
  const { me } = useApp(), { data: people = [], mutate } = usePeople(), router = useRouter(), manage = can(me.role, "members.manage");
  const inv = useSWR<{ id: string; email: string; role: Role; expiresAt: string }[]>(manage ? "/invitations" : null, get);
  const [q, setQ] = useState(""), [inviting, setInviting] = useState(false), [edit, setEdit] = useState<Person | null>(null), [error, setError] = useState("");
  const list = people.filter((p) => `${p.name} ${p.title ?? ""} ${p.email}`.toLowerCase().includes(q.toLowerCase()));
  const dm = async (id: string) => { try { router.push(`/messages/${(await api<{ id: string }>("/conversations", "POST", { kind: "DM", memberId: id })).id}`); } catch (e) { setError(message(e)); } };
  return (
    <div className="mx-auto max-w-4xl space-y-5 p-4 md:p-8">
      <div className="flex flex-wrap items-center gap-3"><h1 className="mr-auto font-display text-2xl font-bold">{t("Contacts")}</h1>{manage && <button className="btn-primary" onClick={() => setInviting(true)}><UserPlus className="h-4 w-4" />{t("Inviter")}</button>}</div>
      <div className="relative"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" /><input className="field pl-9" placeholder={t("Nom, fonction ou adresse")} aria-label={t("Rechercher un contact")} value={q} onChange={(e) => setQ(e.target.value)} /></div><ErrorNote>{error}</ErrorNote>
      <ul className="card divide-y divide-line">{list.map((p) => <li key={p.id} className="flex items-center gap-3 p-3.5"><Avatar name={p.name} presence={p.presence} size={44} /><div className="min-w-0 flex-1"><p className="truncate font-semibold">{p.name}{p.id === me.membershipId && <span className="font-normal text-ink-muted">{" "}{t("(vous)")}</span>}</p><p className="truncate text-sm text-ink-muted">{[p.title, p.email].filter(Boolean).join(" · ")}</p></div><span className="hidden text-xs text-ink-muted sm:block">{t(PRESENCE[p.presence].label)}</span>{p.role !== "MEMBER" && <span className="hidden rounded-full bg-surface-muted px-2 py-0.5 text-xs font-medium sm:block">{t(ROLE_LABEL[p.role])}</span>}{p.id !== me.membershipId && <button className="icon-btn" onClick={() => dm(p.id)} aria-label={t`Écrire à ${p.name}`}><MessageCircle className="h-5 w-5" /></button>}{p.id !== me.membershipId && canManageMember(me.role, p.role) && <button className="icon-btn" onClick={() => setEdit(p)} aria-label={t`Gérer ${p.name}`}><MoreVertical className="h-5 w-5" /></button>}</li>)}{!list.length && <li className="p-8 text-center text-sm text-ink-muted">{t("Personne ne correspond.")}</li>}</ul>
      {!!inv.data?.length && <section><h2 className="mb-2 text-sm font-semibold text-ink-muted">{t("Invitations en attente")}</h2><ul className="card divide-y divide-line text-sm">{inv.data.map((i) => <li key={i.id} className="flex items-center gap-3 p-3.5"><span className="min-w-0 flex-1 truncate">{i.email}<span className="block text-xs text-ink-muted">{t(ROLE_LABEL[i.role])}{" "}{t("· expire le")}{" "}{new Date(i.expiresAt).toLocaleDateString(locale())}</span></span><button className="btn-soft px-3 py-1.5" onClick={async () => { await api(`/invitations/${i.id}`, "DELETE").catch((e) => setError(message(e))); void inv.mutate(); }}>{t("Annuler")}</button></li>)}</ul></section>}
      {inviting && <Invite role={me.role} onClose={() => { setInviting(false); void inv.mutate(); }} />}{edit && <Manage p={edit} me={me.role} onClose={() => setEdit(null)} onDone={() => { setEdit(null); void mutate(); }} />}
    </div>
  );
}
function Invite({ role, onClose }: { role: Role; onClose: () => void }) {
  const [error, setError] = useState(""), [done, setDone] = useState<{ sent: boolean; url: string; email: string } | null>(null), [copied, setCopied] = useState(false);
  if (done) return <Modal title={t("Invitation créée")} onClose={onClose}><p className="mb-3 text-sm">{done.sent ? t`Un e-mail est parti à ${done.email}. Vous pouvez aussi transmettre ce lien :` : t`Transmettez ce lien à ${done.email}, par WhatsApp par exemple :`}</p><div className="flex gap-2"><input readOnly className="field" value={done.url} aria-label={t("Lien d'invitation")} onFocus={(e) => e.target.select()} /><button className="btn-primary px-3" onClick={async () => { await navigator.clipboard.writeText(done.url).then(() => setCopied(true), () => {}); }}><Copy className="h-4 w-4" />{copied ? t("Copié") : t("Copier")}</button></div><p className="mt-3 text-xs text-ink-muted">{t("Lien personnel, valable 7 jours, utilisable une seule fois.")}</p></Modal>;
  return <Modal title={t("Inviter un collègue")} onClose={onClose}><form className="space-y-4" onSubmit={async (e) => { e.preventDefault(); setError(""); const f = Object.fromEntries(new FormData(e.currentTarget)) as { email: string; role: string }; try { setDone({ ...(await api<{ sent: boolean; url: string }>("/invitations", "POST", f)), email: f.email }); } catch (err) { setError(message(err)); } }}><Field label={t("Adresse e-mail")}><input className="field" name="email" type="email" required autoFocus /></Field><Field label={t("Rôle")}><select className="field" name="role" defaultValue="MEMBER">{assignableRoles(role).map((r) => <option key={r} value={r}>{t(ROLE_LABEL[r])}</option>)}</select></Field><ErrorNote>{error}</ErrorNote><button className="btn-primary w-full">{t("Créer l'invitation")}</button></form></Modal>;
}
function Manage({ p, me, onClose, onDone }: { p: Person; me: Role; onClose: () => void; onDone: () => void }) {
  const [error, setError] = useState(""), [confirm, setConfirm] = useState<"revoke" | "owner" | null>(null);
  const run = async (fn: () => Promise<unknown>) => { try { await fn(); onDone(); } catch (e) { setError(message(e)); } };
  if (confirm) return <Modal title={confirm === "owner" ? t`Transférer l'espace à ${p.name} ?` : t`Retirer ${p.name} ?`} onClose={onClose}><p className="mb-4 text-sm text-ink-muted">{confirm === "owner" ? t("Cette personne deviendra propriétaire. Vous resterez administrateur et ne pourrez pas revenir en arrière seul.") : t("L'accès est coupé immédiatement, réunions en cours comprises. Ses messages restent visibles.")}</p><ErrorNote>{error}</ErrorNote><div className="mt-3 flex justify-end gap-2"><button className="btn-soft" onClick={onClose}>{t("Annuler")}</button><button className="btn-danger" onClick={() => run(() => confirm === "owner" ? api(`/members/${p.id}`, "PATCH", { role: "OWNER" }) : api(`/members/${p.id}`, "DELETE"))}>{t("Confirmer")}</button></div></Modal>;
  return <Modal title={p.name} onClose={onClose}><div className="space-y-4"><Field label={t("Rôle")}><select className="field" value={p.role} onChange={(e) => run(() => api(`/members/${p.id}`, "PATCH", { role: e.target.value }))}>{assignableRoles(me).map((r) => <option key={r} value={r}>{t(ROLE_LABEL[r])}</option>)}</select></Field><ErrorNote>{error}</ErrorNote>{me === "OWNER" && <button className="btn-soft w-full" onClick={() => setConfirm("owner")}>{t("Transférer la propriété de l'espace")}</button>}<button className="btn w-full text-red-700 hover:bg-red-500/10 dark:text-red-300" onClick={() => setConfirm("revoke")}>{t("Retirer de l'espace")}</button></div></Modal>;
}

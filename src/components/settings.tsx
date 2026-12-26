"use client";
import { useState } from "react";
import useSWR from "swr";
import { NotificationSettings } from "@/components/notifications";
import { DangerZone } from "@/components/danger";
import { SecuritySettings } from "@/components/security";
import { ErrorNote, Field } from "@/components/ui";
import { useApp } from "@/components/shell/context";
import { fileSize } from "@/domain/files";
import { can } from "@/domain/roles";
import { api, get, message } from "@/lib/api";
import { cn } from "@/lib/cn";

interface Org { name: string; timezone: string; plan: string; room: number; maxDuration: number; members: { used: number; limit: number | null }; minutes: { used: number; limit: number | null; level: string } | null; retentionDays: number | null; ai: { available: boolean; enabled: boolean }; storage: { used: number; limit: number | null; level: string } | null; audit: { id: string; action: string; who: string; at: string; result: string }[] }
const ACTION: Record<string, string> = {
  "organization.create": "Espace créé", "organization.update": "Espace modifié", "member.join": "Arrivée d'un membre", "member.invite": "Invitation créée", "member.invite_cancel": "Invitation annulée", "member.role": "Rôle modifié", "member.revoke": "Membre retiré", "member.kudi_suspend": "Accès coupé depuis Kudi", "member.owner_takeover": "Propriété reprise par un administrateur Kudi",
  "channel.create": "Canal créé", "channel.member_add": "Ajout dans un canal", "channel.member_remove": "Départ d'un canal", "message.moderate": "Message supprimé par un responsable", "meeting.create": "Réunion créée", "meeting.update": "Réunion modifiée", "meeting.cancel": "Réunion annulée", "meeting.start": "Réunion démarrée", "meeting.end": "Réunion terminée",
  "organization.retention": "Conservation modifiée", "ai.enable": "IA activée", "ai.disable": "IA désactivée",
  "daily.create": "Daily créé", "daily.update": "Daily modifié", "action.assign": "Action confiée", "action.delete": "Action supprimée",
  "meeting.admit": "Participant admis", "meeting.deny": "Participant refusé", "meeting.remove": "Participant exclu", "meeting.cohost": "Co-hôte nommé", "meeting.lock": "Réunion verrouillée", "meeting.unlock": "Réunion déverrouillée", "meeting.lobby_on": "Salle d'attente activée", "meeting.lobby_off": "Salle d'attente désactivée",
};
function Form({ children, onSave }: { children: React.ReactNode; onSave: (f: Record<string, string>) => Promise<unknown> }) {
  const [msg, setMsg] = useState(""), [error, setError] = useState("");
  return <form className="space-y-4" onSubmit={async (e) => { e.preventDefault(); setMsg(""); setError(""); try { await onSave(Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>); setMsg("Enregistré."); } catch (err) { setError(message(err)); } }}>{children}<ErrorNote>{error}</ErrorNote><div className="flex items-center gap-3"><button className="btn-primary">Enregistrer</button><span role="status" className="text-sm text-accent-600 dark:text-accent-400">{msg}</span></div></form>;
}
function Meter({ label, used, limit, warn, format = (n) => n.toLocaleString("fr-FR") }: { label: string; used: number; limit: number | null; warn?: boolean; format?: (n: number) => string }) {
  return <div><div className="mb-1.5 flex justify-between text-sm"><span>{label}</span><b className="tabular-nums">{format(used)}{limit !== null && ` / ${format(limit)}`}</b></div>{limit !== null && <div className="h-2 overflow-hidden rounded-full bg-surface-muted" role="meter" aria-label={label} aria-valuenow={used} aria-valuemin={0} aria-valuemax={limit}><div className={cn("h-full rounded-full", warn ? "bg-amber-500" : "bg-brand-500")} style={{ width: `${Math.min(100, (used / limit) * 100)}%` }} /></div>}</div>;
}
export function SettingsScreen() {
  const { me, refreshMe } = useApp(), { data: org, mutate } = useSWR<Org>("/organization", get), zones = typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone").filter((z) => /^(Africa|Europe|America|Asia|Indian)\//.test(z)) : [me.org.timezone];
  const section = "card space-y-4 p-5 md:p-6", h = "font-display text-lg font-bold";
  return (
    <div className="mx-auto max-w-3xl space-y-5 p-4 md:p-8"><h1 className="font-display text-2xl font-bold">Paramètres</h1>
      <section className={section}><h2 className={h}>Mon profil</h2><Form onSave={async (f) => { await api("/me", "PATCH", f); refreshMe(); }}><div className="grid gap-4 sm:grid-cols-2"><Field label="Nom affiché"><input className="field" name="name" defaultValue={me.user.name} required /></Field><Field label="Fonction"><input className="field" name="title" defaultValue={me.title ?? ""} maxLength={80} /></Field></div></Form></section>
      <SecuritySettings className={section} heading={h} />
      <NotificationSettings className={section} heading={h} />
      {org && <section className={section}><h2 className={h}>Offre et utilisation</h2><p className="text-sm text-ink-muted">Offre <b className="text-ink">{org.plan}</b> · {org.room} participants par réunion · {org.maxDuration >= 60 ? `${Math.floor(org.maxDuration / 60)} h` : `${org.maxDuration} min`} au plus{me.org.kudi && " · gérée depuis Kudi"}</p><Meter label="Membres" used={org.members.used} limit={org.members.limit} />{org.minutes && <Meter label="Minutes-participants ce mois-ci" used={org.minutes.used} limit={org.minutes.limit} warn={org.minutes.level !== "ok"} />}{org.storage && me.filesEnabled && <Meter label="Fichiers joints" used={org.storage.used} limit={org.storage.limit} warn={org.storage.level !== "ok"} format={fileSize} />}{org.minutes?.level === "reached" && <p className="rounded-lg bg-amber-500/15 px-3 py-2 text-sm">Quota atteint : les réunions en cours continuent, mais aucune nouvelle ne peut démarrer avant le mois prochain ou un changement d&apos;offre.</p>}</section>}
      {org && can(me.role, "org.manage") && <section className={section}><h2 className={h}>Espace</h2><Form onSave={async (f) => { const days = Number(f.retentionDays); if (days && (!org.retentionDays || days < org.retentionDays) && !confirm("Les messages et fichiers plus anciens que cette durée seront effacés définitivement, pour tout le monde. Continuer ?")) throw new Error("Rien n'a été modifié."); await api("/organization", "PATCH", f); await mutate(); refreshMe(); }}><div className="grid gap-4 sm:grid-cols-2"><Field label="Nom de l'entreprise"><input className="field" name="name" defaultValue={org.name} required /></Field><Field label="Fuseau horaire" hint="Utilisé dans les e-mails d'invitation."><select className="field" name="timezone" defaultValue={org.timezone}>{[...new Set([org.timezone, ...zones])].map((z) => <option key={z}>{z}</option>)}</select></Field><Field label="Conservation des messages et fichiers" hint="Au-delà, ils sont effacés définitivement."><select className="field" name="retentionDays" key={org.retentionDays ?? 0} defaultValue={org.retentionDays ?? 0}><option value="0">Sans limite</option><option value="90">3 mois</option><option value="365">1 an</option><option value="730">2 ans</option><option value="1825">5 ans</option></select></Field></div></Form></section>}
      {org?.ai.available && can(me.role, "org.manage") && <section className={section}><h2 className={h}>Intelligence artificielle</h2><p className="text-sm text-ink-muted">Propose une synthèse du Daily, toujours relue par un responsable avant publication. Les réponses du jour sont alors transmises à Groq, prestataire situé aux États-Unis ; les noms des membres sont remplacés par des numéros. Prévenez votre équipe avant d&apos;activer.</p><button className={org.ai.enabled ? "btn-soft" : "btn-primary"} onClick={async () => { await api("/organization", "PATCH", { aiEnabled: !org.ai.enabled }); await mutate(); refreshMe(); }}>{org.ai.enabled ? "Désactiver l'IA" : "Activer l'IA"}</button></section>}
      {!!org?.audit.length && <section className={section}><h2 className={h}>Journal d&apos;audit</h2><p className="text-sm text-ink-muted">Actions d&apos;administration récentes. Le contenu des conversations n&apos;y figure jamais.</p><ul className="max-h-80 divide-y divide-line overflow-y-auto text-sm">{org.audit.map((a) => <li key={a.id} className="flex flex-wrap justify-between gap-x-4 py-2"><span>{ACTION[a.action] ?? a.action}<span className="text-ink-muted"> · {a.who}</span></span><time className="text-ink-muted">{new Date(a.at).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" })}</time></li>)}</ul></section>}
      <DangerZone className={section} heading={h} />
    </div>
  );
}

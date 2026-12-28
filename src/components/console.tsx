"use client";
import { useState } from "react";
import useSWR from "swr";
import { BarChart3, Building2, FileText, Inbox, Search } from "lucide-react";
import { PAGE_LABEL } from "@/domain/audience";
import type { Audience } from "@/server/audience";
import { Empty, ErrorNote, Field, Modal } from "@/components/ui";
import { PERIODS, addDays, amounts, monthlyPrice } from "@/domain/billing";
import { PRICES } from "@/domain/plans";
import { api, get, message } from "@/lib/api";
import { cn } from "@/lib/cn";
import type { InvoiceDto } from "@/server/billing";
import type { Mode, Overview } from "@/server/platform";

/** Console de l'équipe Jigi, en français seulement. */
type Space = Overview["spaces"][number];
type Request = Overview["requests"][number];
const MODE: Record<Mode, string> = { FREE: "Gratuit", COMPANY: "Entreprise", GIFT: "Illimité offert", KUDI: "Selon Kudi" };
const STATE = { NEW: "Nouvelle", CONTACTED: "Contactée", WON: "Signée", LOST: "Sans suite" } as const;
const KIND: Record<string, string> = { COMPANY: "Offre Entreprise", KUDI: "Option Kudi", OTHER: "Autre besoin" };
const fcfa = (n: number) => `${n.toLocaleString("fr-FR")} FCFA`;
const date = (d: string) => new Date(d.length === 10 ? `${d}T00:00:00Z` : d).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const Tag = ({ tone = "muted", children }: { tone?: "muted" | "good" | "bad" | "info"; children: React.ReactNode }) => <span className={cn("inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold", { muted: "bg-surface-muted text-ink-muted", good: "bg-accent-500/15 text-accent-700 dark:text-accent-400", bad: "bg-red-500/10 text-red-700 dark:text-red-300", info: "bg-tint text-link" }[tone])}>{children}</span>;
const InvoiceTag = ({ i }: { i: InvoiceDto }) => <Tag tone={i.state === "PAID" ? "good" : i.late ? "bad" : i.state === "DUE" ? "info" : "muted"}>{i.state === "PAID" ? "Payée" : i.state === "CANCELLED" ? "Annulée" : i.late ? "En retard" : "À payer"}</Tag>;
type Run = (fn: () => Promise<unknown>, done?: string) => Promise<boolean>;

export function ConsoleScreen() {
  const { data, error, mutate } = useSWR<Overview>("/platform", get), [tab, setTab] = useState<"spaces" | "requests" | "invoices" | "audience" | "settings">("spaces"), [open, setOpen] = useState<string | null>(null), [q, setQ] = useState(""), [note, setNote] = useState({ bad: false, text: "" });
  const run: Run = async (fn, done = "Enregistré.") => { setNote({ bad: false, text: "" }); try { await fn(); await mutate(); setNote({ bad: false, text: done }); return true; } catch (e) { setNote({ bad: true, text: message(e) }); return false; } };
  if (error) return <div className="p-8"><ErrorNote>{message(error)}</ErrorNote></div>;
  if (!data) return <p className="p-8 text-ink-muted" role="status">Chargement…</p>;
  const paying = data.spaces.filter((s) => s.mode === "COMPANY"), due = data.invoices.filter((i) => i.state === "DUE"), fresh = data.requests.filter((r) => r.state === "NEW").length, space = data.spaces.find((s) => s.id === open);
  const norm = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase(), spaces = data.spaces.filter((s) => norm(`${s.name} ${s.owner?.name} ${s.owner?.email}`).includes(norm(q.trim())));
  const tabs = [["spaces", `Espaces (${data.spaces.length})`], ["requests", `Demandes${fresh ? ` (${fresh})` : ""}`], ["invoices", "Factures"], ["audience", "Audience"], ["settings", "Réglages"]] as const;
  return (
    <div className="mx-auto max-w-5xl space-y-6 p-4 md:p-8">
      <h1 className="font-display text-2xl font-bold">Console</h1>
      <dl className="grid grid-cols-2 gap-x-6 gap-y-4 border-y border-line py-5 md:grid-cols-4">{[["Espaces", data.spaces.length], ["Espaces payants", paying.length], ["Par mois, hors taxe", fcfa(paying.reduce((n, s) => n + monthlyPrice(s.limit ?? 0), 0))], ["À encaisser", fcfa(due.reduce((n, i) => n + i.total, 0))]].map(([k, v]) => <div key={k}><dt className="text-sm text-ink-muted">{k}</dt><dd className="mt-1 font-display text-xl font-bold tabular-nums">{v}</dd></div>)}</dl>
      {!data.settings && tab !== "settings" && <p className="rounded-lg bg-tint px-4 py-3 text-sm">Aucune facture ne peut partir avant que l&apos;émetteur et les moyens de paiement soient remplis. <button className="font-semibold text-link hover:underline" onClick={() => setTab("settings")}>Remplir les réglages</button></p>}
      <div className="flex gap-1 overflow-x-auto border-b border-line" role="tablist">{tabs.map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => { setTab(k); setNote({ bad: false, text: "" }); }} className={cn("whitespace-nowrap border-b-2 px-3 py-2.5 text-sm font-semibold", tab === k ? "border-brand-500 text-link" : "border-transparent text-ink-muted hover:text-ink")}>{l}</button>)}</div>
      {!space && (note.bad ? <ErrorNote>{note.text}</ErrorNote> : note.text && <p role="status" className="text-sm text-accent-600 dark:text-accent-400">{note.text}</p>)}
      {tab === "spaces" && <><div className="relative max-w-md"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" /><input className="field pl-9" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nom, propriétaire ou e-mail" aria-label="Rechercher un espace" /></div>
        {!spaces.length ? <Empty icon={Building2} title="Aucun espace">{q ? "Aucun espace ne correspond à cette recherche." : "Les espaces apparaissent ici dès leur création."}</Empty> : <ul className="card divide-y divide-line">{spaces.map((s) => <li key={s.id}><button onClick={() => { setOpen(s.id); setNote({ bad: false, text: "" }); }} className="flex w-full flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3.5 text-left hover:bg-surface-muted"><span className="min-w-0 flex-1 basis-56"><b className="block truncate">{s.name}</b><span className="block truncate text-sm text-ink-muted">{s.owner ? `${s.owner.name} · ${s.owner.email}` : "Sans propriétaire"}</span></span><span className="text-sm tabular-nums text-ink-muted">{s.members}{s.limit !== null && ` / ${s.limit}`} membres</span>{due.some((i) => i.spaceId === s.id && i.late) && <Tag tone="bad">En retard</Tag>}<Tag tone={s.mode === "COMPANY" ? "good" : s.mode === "FREE" ? "muted" : "info"}>{MODE[s.mode]}</Tag></button></li>)}</ul>}</>}
      {tab === "requests" && (!data.requests.length ? <Empty icon={Inbox} title="Aucune demande">Les demandes envoyées depuis la page de présentation arrivent ici.</Empty> : <ul className="space-y-3">{data.requests.map((r) => <RequestCard key={r.id} r={r} run={run} space={data.spaces.find((s) => s.id === r.spaceId)} onOpen={setOpen} />)}</ul>)}
      {tab === "invoices" && (!data.invoices.length ? <Empty icon={FileText} title="Aucune facture">Ouvrez un espace en offre Entreprise pour créer la première.</Empty> : <Invoices list={data.invoices} run={run} today={data.today} />)}
      {tab === "audience" && <AudienceTab />}
      {tab === "settings" && <Settings data={data} run={run} />}
      {space && <SpaceModal key={space.id} s={space} data={data} run={run} note={note} onClose={() => { setOpen(null); setNote({ bad: false, text: "" }); }} />}
    </div>
  );
}

function RequestCard({ r, run, space, onOpen }: { r: Request; run: Run; space?: Space; onOpen: (id: string) => void }) {
  return <li className="card space-y-3 p-4 md:p-5"><div className="flex flex-wrap items-start justify-between gap-3"><div><b className="text-lg">{r.company}</b><p className="text-sm text-ink-muted">{KIND[r.kind]}{r.users && ` · ${r.users} utilisateurs`} · {date(r.createdAt)}</p></div><select aria-label={`Suivi de ${r.company}`} className="field w-auto" value={r.state} onChange={(e) => void run(() => api(`/platform/requests/${r.id}`, "PATCH", { state: e.target.value }))}>{Object.entries(STATE).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
    <p className="text-sm">{r.name} · <a className="text-link hover:underline" href={`mailto:${r.email}`}>{r.email}</a>{r.phone && <> · <a className="text-link hover:underline" href={`tel:${r.phone.replace(/[^+\d]/g, "")}`}>{r.phone}</a></>}</p>{r.message && <p className="whitespace-pre-line break-words text-sm">{r.message}</p>}
    <div className="flex gap-2">{space ? <button className="btn-soft" onClick={() => onOpen(space.id)}>Ouvrir l&apos;espace</button> : <span className="self-center text-sm text-ink-muted">Pas encore d&apos;espace Jigi</span>}<button className="btn-soft ml-auto" onClick={() => { if (confirm(`Supprimer la demande de ${r.company} ?`)) void run(() => api(`/platform/requests/${r.id}`, "DELETE"), "Demande supprimée."); }}>Supprimer</button></div></li>;
}

function Invoices({ list, run, today, compact }: { list: InvoiceDto[]; run: Run; today: string; compact?: boolean }) {
  const [pay, setPay] = useState<string | null>(null);
  return <ul className={cn("divide-y divide-line", !compact && "card px-4")}>{list.map((i) => <li key={i.id} className="space-y-3 py-3.5"><div className="flex flex-wrap items-center gap-x-4 gap-y-1"><div className="min-w-0 flex-1 basis-56"><a href={`/factures/${i.id}`} target="_blank" className="font-semibold text-link hover:underline">{i.number}</a>{!compact && <span> · {i.customer.name}</span>}<p className="text-sm text-ink-muted">{date(i.start)} au {date(addDays(i.end, -1))} · {i.state === "PAID" ? `payée le ${date(i.paidOn!)}${i.reference ? `, réf. ${i.reference}` : ""}` : `à payer avant le ${date(i.dueOn)}`}</p></div><b className="tabular-nums">{fcfa(i.total)}</b><InvoiceTag i={i} /></div>
    {i.state === "DUE" && pay !== i.id && <div className="flex flex-wrap gap-2"><button className="btn-primary" onClick={() => setPay(i.id)}>Paiement reçu</button><button className="btn-soft" onClick={() => { if (confirm(`Annuler la facture ${i.number} ? Son numéro ne sera pas réutilisé.`)) void run(() => api(`/platform/invoices/${i.id}`, "PATCH", { action: "cancel" }), "Facture annulée."); }}>Annuler la facture</button></div>}
    {pay === i.id && <form className="grid gap-3 rounded-lg bg-surface-muted p-3 sm:grid-cols-2" onSubmit={async (e) => { e.preventDefault(); const f = Object.fromEntries(new FormData(e.currentTarget)); if (await run(() => api(`/platform/invoices/${i.id}`, "PATCH", { action: "pay", ...f }), "Paiement enregistré.")) setPay(null); }}><Field label="Reçu le"><input className="field" type="date" name="paidOn" max={today} defaultValue={today} required /></Field><Field label="Moyen"><select className="field" name="method"><option value="MOBILE">Mobile Money</option><option value="TRANSFER">Virement</option><option value="CASH">Espèces</option><option value="OTHER">Autre</option></select></Field><Field label="Référence du paiement"><input className="field" name="reference" maxLength={120} /></Field><div className="flex items-end gap-2"><button className="btn-primary">Enregistrer le paiement</button><button type="button" className="btn-soft" onClick={() => setPay(null)}>Fermer</button></div></form>}
    {i.state === "PAID" && <button className="text-sm text-ink-muted hover:underline" onClick={() => { if (confirm(`Retirer le paiement de ${i.number} ? La facture redeviendra à payer.`)) void run(() => api(`/platform/invoices/${i.id}`, "PATCH", { action: "unpay" }), "Paiement retiré."); }}>Corriger une erreur : retirer le paiement</button>}</li>)}</ul>;
}

interface Usage { minutes: Lim; recording: Lim; storage: Lim }
interface Lim { used: number; limit: number | null }
function SpaceModal({ s, data, run, note, onClose }: { s: Space; data: Overview; run: Run; note: { bad: boolean; text: string }; onClose: () => void }) {
  const [mode, setMode] = useState<Mode>(s.mode), [users, setUsers] = useState(String(s.mode === "COMPANY" ? s.limit : Math.max(PRICES.companyUsers, s.members))), [months, setMonths] = useState(s.billingMonths), { data: u } = useSWR<Usage>(`/platform/spaces/${s.id}`, get);
  const n = Math.max(PRICES.companyUsers, Number(users) || 0), total = data.settings && amounts(s.limit ?? 0, s.billingMonths, data.settings.taxRate).total, list = data.invoices.filter((i) => i.spaceId === s.id), gb = (b: number) => `${(b / 1024 ** 3).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} Go`, lim = (l: Lim, f = (x: number) => x.toLocaleString("fr-FR")) => `${f(l.used)}${l.limit === null ? "" : ` / ${f(l.limit)}`}`;
  return <Modal title={s.name} onClose={onClose}><div className="space-y-6">
    <dl className="grid grid-cols-2 gap-3 text-sm">{[["Propriétaire", s.owner?.name ?? "Aucun"], ["Membres", `${s.members}${s.limit === null ? "" : ` / ${s.limit}`}`], ["Minutes ce mois-ci", u ? lim(u.minutes) : "…"], ["Minutes enregistrées", u ? lim(u.recording) : "…"], ["Fichiers", u ? lim(u.storage, gb) : "…"], ["Payé jusqu'au", s.paidUntil ? date(addDays(s.paidUntil, -1)) : "Aucun paiement"]].map(([k, v]) => <div key={k} className="min-w-0"><dt className="text-ink-muted">{k}</dt><dd className="break-words font-semibold">{v}</dd></div>)}</dl>
    <form className="space-y-4 border-t border-line pt-5" onSubmit={(e) => { e.preventDefault(); const details = String(new FormData(e.currentTarget).get("details") ?? ""); if (mode === "COMPANY" && n < s.members && !confirm(`Cet espace compte déjà ${s.members} membres. Ils gardent leur accès, mais personne ne pourra plus être ajouté. Continuer ?`)) return; if (mode === "FREE" && s.mode !== "FREE" && !confirm(`Repasser ${s.name} en gratuit ? Les réunions seront limitées à 40 minutes et 5 personnes.`)) return; void run(() => api(`/platform/spaces/${s.id}`, "PATCH", { mode, months, details, ...(mode === "COMPANY" ? { users: Number(users) } : {}) }), "Offre enregistrée."); }}>
      <Field label="Offre"><select className="field" value={mode} onChange={(e) => setMode(e.target.value as Mode)}><option value="FREE">Gratuit</option><option value="COMPANY">Entreprise, facturée</option><option value="GIFT">Illimité offert, sans facture</option>{s.kudi && <option value="KUDI">Selon son abonnement Kudi</option>}</select></Field>
      {mode === "COMPANY" && <><div className="grid gap-4 sm:grid-cols-2"><Field label="Utilisateurs"><input className="field" type="number" min={PRICES.companyUsers} max={5000} value={users} onChange={(e) => setUsers(e.target.value)} required /></Field><Field label="Facturer tous les"><select className="field" value={months} onChange={(e) => setMonths(Number(e.target.value))}>{PERIODS.map((p) => <option key={p} value={p}>{p} mois</option>)}</select></Field></div><p className="text-sm">{fcfa(monthlyPrice(n))} HT par mois{months > 1 && `, soit ${fcfa(monthlyPrice(n) * months)} HT par facture`}</p><Field label="Mentions du client sur la facture" hint="Raison sociale, adresse, identifiants."><textarea className="field" name="details" rows={3} maxLength={1000} defaultValue={s.billingDetails} /></Field></>}
      {mode === "GIFT" && <p className="text-sm text-ink-muted">Membres, minutes, fichiers et enregistrements sans limite. 50 personnes et 12 heures au plus par réunion. La consommation reste à votre charge.</p>}
      {mode === "KUDI" && <p className="text-sm text-ink-muted">L&apos;offre sera recalculée à la prochaine entrée d&apos;un membre depuis Kudi.</p>}
      {note.bad ? <ErrorNote>{note.text}</ErrorNote> : <p role="status" className="text-sm text-accent-600 empty:hidden dark:text-accent-400">{note.text}</p>}<button className="btn-primary">Enregistrer l&apos;offre</button></form>
    {(s.mode === "COMPANY" || !!list.length) && <div className="space-y-3 border-t border-line pt-5"><h3 className="font-display font-bold">Factures</h3>{s.mode === "COMPANY" && !list.some((i) => i.state === "DUE") && <button className="btn-soft" disabled={!data.settings} onClick={() => { if (confirm(`Créer la facture et l'envoyer par e-mail à ${s.owner?.name ?? "l'espace"} ?`)) void run(() => api("/platform/invoices", "POST", { spaceId: s.id, months: s.billingMonths }), "Facture créée."); }}>Créer la facture{total ? ` de ${fcfa(total)}` : ""}</button>}{!data.settings && <p className="text-sm text-ink-muted">Remplissez d&apos;abord les réglages.</p>}<Invoices list={list} run={run} today={data.today} compact /></div>}
  </div></Modal>;
}

function Settings({ data, run }: { data: Overview; run: Run }) {
  const s = data.settings;
  return <form className="card max-w-2xl space-y-4 p-5 md:p-6" onSubmit={(e) => { e.preventDefault(); void run(() => api("/platform/settings", "PUT", Object.fromEntries(new FormData(e.currentTarget)))); }}><h2 className="font-display text-lg font-bold">Facturation</h2><p className="text-sm text-ink-muted">Ces informations figurent sur les prochaines factures. Celles déjà créées ne changent pas.</p>
    <Field label="Émetteur"><input className="field" name="name" defaultValue={s?.name} maxLength={160} required /></Field><Field label="Adresse et identifiants" hint="Forme juridique, adresse, numéros d'immatriculation et fiscal."><textarea className="field" name="details" rows={4} defaultValue={s?.details} maxLength={1000} required /></Field><Field label="Comment payer" hint="Numéros Mobile Money, compte bancaire. Repris dans les e-mails."><textarea className="field" name="payment" rows={4} defaultValue={s?.payment} maxLength={1000} required /></Field>
    <div className="grid gap-4 sm:grid-cols-[8rem_1fr]"><Field label="Taxe (%)"><input className="field" name="taxRate" type="number" min={0} max={100} step="0.01" defaultValue={s?.taxRate} required /></Field><Field label="Mention sur la taxe" hint="À valider avec votre comptable."><input className="field" name="taxNote" defaultValue={s?.taxNote} maxLength={400} /></Field></div><button className="btn-primary">Enregistrer les réglages</button></form>;
}

const DEVICE: Record<string, string> = { mobile: "Mobile", tablette: "Tablette", ordinateur: "Ordinateur" };
const regions = new Intl.DisplayNames(["fr"], { type: "region" });
const country = (c: string) => { if (c === "--") return "Inconnu"; try { return regions.of(c) ?? c; } catch { return c; } };
const pct = (a: number, b: number) => (b ? `${((a / b) * 100).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} %` : "—");

/** Fréquentation des pages publiques : compteurs agrégés, sans cookie ni donnée personnelle. */
function AudienceTab() {
  const [days, setDays] = useState(30), { data, error } = useSWR<Audience>(`/platform/audience?jours=${days}`, get);
  if (error) return <ErrorNote>{message(error)}</ErrorNote>;
  if (!data) return <p className="text-ink-muted" role="status">Chargement…</p>;
  const { total } = data, max = Math.max(1, ...data.series.map((d) => d.views));
  const List = ({ title, rows, label }: { title: string; rows: Audience["pages"]; label: (s: string) => string }) => <div className="card p-4"><h3 className="mb-2 font-display font-bold">{title}</h3>{!rows.length ? <p className="text-sm text-ink-muted">Aucune donnée.</p> : <table className="w-full text-sm"><thead><tr className="text-left text-ink-muted"><th className="py-1 font-normal"></th><th className="py-1 text-right font-normal">Visites</th><th className="py-1 text-right font-normal">Vues</th></tr></thead><tbody>{rows.map((r) => <tr key={r.label} className="border-t border-line"><td className="py-1.5">{label(r.label)}</td><td className="py-1.5 text-right tabular-nums">{r.visits.toLocaleString("fr-FR")}</td><td className="py-1.5 text-right tabular-nums text-ink-muted">{r.views.toLocaleString("fr-FR")}</td></tr>)}</tbody></table>}</div>;
  return <div className="space-y-5" data-testid="audience">
    <div className="flex flex-wrap items-center gap-2">{[7, 30, 90].map((n) => <button key={n} className={cn("rounded-full px-3 py-1 text-sm font-semibold", n === days ? "bg-brand-500 text-white" : "bg-surface-muted text-ink-muted hover:text-ink")} onClick={() => setDays(n)}>{n} jours</button>)}<span className="text-sm text-ink-muted">Présentation, demande d&apos;offre, inscription et téléchargement Android. Sans cookie ; robots exclus.</span></div>
    <dl className="grid grid-cols-2 gap-x-6 gap-y-4 border-y border-line py-5 md:grid-cols-4">{[["Visites", total.visits.toLocaleString("fr-FR")], ["Pages vues", total.views.toLocaleString("fr-FR")], ["Demandes d'offre", data.requests.toLocaleString("fr-FR")], ["Demandes / visites", pct(data.requests, total.visits)]].map(([k, v]) => <div key={k}><dt className="text-sm text-ink-muted">{k}</dt><dd className="mt-1 font-display text-xl font-bold tabular-nums">{v}</dd></div>)}</dl>
    <div className="card p-4"><div className="mb-2 flex items-center gap-2"><BarChart3 className="h-4 w-4 text-link" /><h3 className="font-display font-bold">Par jour</h3><span className="text-xs text-ink-muted">vues (clair) et visites (foncé), heure UTC</span></div>
      <div className="flex h-36 items-end gap-[2px]">{data.series.map((d) => <div key={d.day} className="relative flex h-full flex-1 items-end" title={`${date(d.day)} : ${d.visits} visite(s), ${d.views} vue(s)`}><div className="w-full rounded-t bg-brand-500/25" style={{ height: `${(d.views / max) * 100}%` }} /><div className="absolute bottom-0 w-full rounded-t bg-brand-500" style={{ height: `${(d.visits / max) * 100}%` }} /></div>)}</div>
      <div className="mt-1 flex justify-between text-xs text-ink-muted"><span>{date(data.series[0]!.day)}</span><span>{date(data.series.at(-1)!.day)}</span></div></div>
    <div className="grid gap-4 md:grid-cols-2">
      <List title="Pages" rows={data.pages} label={(p) => PAGE_LABEL[p] ?? p} />
      <List title="Provenance" rows={data.sources} label={(s) => s.replace(/^campagne:/, "Campagne : ")} />
      <List title="Pays" rows={data.countries} label={country} />
      <List title="Appareils" rows={data.devices} label={(d) => DEVICE[d] ?? d} />
    </div>
  </div>;
}

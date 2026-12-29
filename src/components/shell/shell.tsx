"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Bell, Briefcase, CalendarDays, Check, ChevronDown, ClipboardCheck, ExternalLink, FolderOpen, HardHat, Hash, Home, LayoutGrid, LogOut, Menu, MessageCircle, Moon, Phone, Search, Settings, Sun, Users, UsersRound, Video, X } from "lucide-react";
import { Logo } from "@/components/logo";
import { Avatar, Badge, GroupIcon, OrgLogo, PRESENCE } from "@/components/ui";
import { ROLE_LABEL } from "@/domain/roles";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { clearLocal } from "@/lib/local";
import { disablePush } from "@/lib/push";
import { range, time } from "@/lib/format";
import { peerId, type MeDto, type MeetingDto, type Person } from "@/lib/types";
import { AppProvider, useApp, useConversations, useDailies, useMeetings } from "./context";
import { locale, t } from "@/lib/i18n";
import { formatPhone } from "@/domain/phone";

const NAV = [
  { href: "/", label: "Accueil", icon: Home }, { href: "/messages", label: "Messages", icon: MessageCircle }, { href: "/reunions", label: "Réunions", icon: Video },
  { href: "/equipes", label: "Équipes", icon: UsersRound }, { href: "/agenda", label: "Agenda", icon: CalendarDays }, { href: "/daily", label: "Daily", icon: ClipboardCheck }, { href: "/documents", label: "Documents", icon: FolderOpen },
  { href: "/terrain", label: "Terrain", icon: HardHat }, { href: "/contacts", label: "Contacts", icon: Users }, { href: "/parametres", label: "Paramètres", icon: Settings },
];
const active = (path: string, href: string) => (href === "/" ? path === "/" : path === href || path.startsWith(`${href}/`));

function useDismiss(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const click = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) close(); }, key = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    document.addEventListener("mousedown", click); document.addEventListener("keydown", key);
    return () => { document.removeEventListener("mousedown", click); document.removeEventListener("keydown", key); };
  });
  return ref;
}

function Sidebar({ open, onClose }: { open: boolean; onClose: () => void }) {
  const path = usePathname(), { me } = useApp(), { data: convs = [] } = useConversations(), { data: dailies = [] } = useDailies(), due = dailies.filter((d) => d.today && !d.today.mine).length;
  const unread = convs.reduce((n, c) => n + c.unread, 0), mentions = convs.some((c) => c.mentions > 0 || (c.kind !== "CHANNEL" && c.unread > 0));
  return (<>
    {open && <div className="fixed inset-0 z-30 bg-navy-950/60 lg:hidden" onClick={onClose} />}
    <aside className={cn("fixed inset-y-0 left-0 z-40 flex w-[260px] flex-col bg-navy-900 text-slate-200 transition-transform lg:visible lg:translate-x-0", open ? "translate-x-0" : "invisible -translate-x-full")}>
      <div className="flex h-20 items-center justify-between px-5"><Link href="/" onClick={onClose}><Logo onDark /></Link><button className="p-2 text-slate-400 hover:text-white lg:hidden" onClick={onClose} aria-label={t("Fermer le menu")}><X className="h-5 w-5" /></button></div>
      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-2" aria-label={t("Navigation principale")}>
        {[...NAV, ...(me.operator ? [{ href: "/console", label: "Console", icon: Briefcase }] : [])].map((n) => (
          <div key={n.href} className={cn(n.href === "/parametres" && "mt-3 border-t border-navy-700 pt-3")}>
            <Link href={n.href} onClick={onClose} aria-current={active(path, n.href) ? "page" : undefined} className={cn("flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition", active(path, n.href) ? "bg-brand-500 text-white" : "text-slate-300 hover:bg-navy-800 hover:text-white")}>
              <n.icon className="h-[18px] w-[18px]" /><span className="flex-1">{t(n.label)}</span>{n.href === "/messages" && <Badge n={unread} strong={mentions} />}{n.href === "/daily" && <Badge n={due} />}
            </Link>
          </div>
        ))}
      </nav>
      <div className="m-3 space-y-2">
        <OrgSwitcher />
        {me.org.kudi && me.kudiUrl && <a href={me.kudiUrl} target="_blank" rel="noopener" className="flex items-center gap-3 rounded-xl border border-navy-700 px-3 py-3 text-sm font-medium hover:bg-navy-800"><span className="grid h-7 w-7 place-items-center rounded-md bg-gradient-to-br from-brand-500 to-accent-500 font-display text-sm font-extrabold text-white">K</span><span className="flex-1">{t("Ouvrir Kudi")}</span><ExternalLink className="h-4 w-4 text-slate-400" /></a>}
      </div>
    </aside>
  </>);
}

function OrgSwitcher() {
  const { me } = useApp();
  return (
    <div className="flex items-center gap-3 rounded-xl border border-navy-700 bg-navy-800/70 p-3">{me.org.logo && <OrgLogo src={`/api/v1/pictures/${me.org.logo}`} className="h-10 w-10 p-1" />}<div className="min-w-0 flex-1">
      <p className="text-[11px] text-slate-400">{t("Espace actif")}</p>
      {me.orgs.length > 1 ? (
        <select aria-label={t("Changer d'espace")} value={me.org.id} onChange={async (e) => { await api("/me/organization", "POST", { id: e.target.value }); location.assign("/"); }} className="mt-1 w-full rounded-md bg-navy-700 px-2 py-1.5 text-sm font-semibold text-white">
          {me.orgs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
        </select>
      ) : <p className="mt-0.5 truncate text-sm font-semibold text-white">{me.org.name}</p>}
    </div></div>
  );
}

interface Found { messages: { id: string; conversationId: string; excerpt: string; createdAt: string; sender: string; where: string }[]; people: Person[] }
function GlobalSearch() {
  const [q, setQ] = useState(""), [found, setFound] = useState<Found | null>(null), [open, setOpen] = useState(false);
  const input = useRef<HTMLInputElement>(null), router = useRouter(), ref = useDismiss(open, () => setOpen(false));
  useEffect(() => { const k = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); input.current?.focus(); } }; addEventListener("keydown", k); return () => removeEventListener("keydown", k); }, []);
  useEffect(() => {
    if (q.trim().length < 2) { setFound(null); return; }
    let stale = false;
    const t = setTimeout(() => { api<Found>(`/search?q=${encodeURIComponent(q)}`).then((r) => { if (!stale) setFound(r); }, () => {}); }, 250);
    return () => { stale = true; clearTimeout(t); };
  }, [q]);
  const go = (to: string) => { setOpen(false); setQ(""); router.push(to); };
  return (
    <div ref={ref} className="relative hidden max-w-lg flex-1 md:block">
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
      <input ref={input} value={q} onChange={(e) => { setQ(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)} className="field pl-9 pr-14" placeholder={t("Rechercher un message ou une personne")} aria-label={t("Recherche")} />
      <kbd className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded border border-line bg-surface-muted px-1.5 text-[10px] text-ink-muted">⌘ K</kbd>
      {open && found && (
        <div className="absolute inset-x-0 top-12 z-30 max-h-[60vh] overflow-y-auto rounded-xl border border-line bg-surface p-1.5 shadow-xl">
          {found.people.map((p) => <button key={p.id} className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm hover:bg-surface-muted" onClick={async () => go(`/messages/${(await api<{ id: string }>("/conversations", "POST", { kind: "DM", memberId: p.id })).id}`)}><Avatar name={p.name} id={p.id} size={28} /><span className="font-medium">{p.name}</span><span className="text-xs text-ink-muted">{p.title}</span></button>)}
          {found.messages.map((m) => <button key={m.id} className="block w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-surface-muted" onClick={() => go(`/messages/${m.conversationId}`)}><span className="text-xs text-ink-muted">{m.sender} · {m.where} · {new Date(m.createdAt).toLocaleDateString(locale())}</span><span className="line-clamp-2 block">{m.excerpt}</span></button>)}
          {!found.people.length && !found.messages.length && <p className="px-3 py-4 text-center text-sm text-ink-muted">{t`Aucun résultat pour « ${q} ».`}</p>}
        </div>
      )}
    </div>
  );
}

function Notifications() {
  const [open, setOpen] = useState(false), ref = useDismiss(open, () => setOpen(false));
  const { me } = useApp(), { data: convs = [] } = useConversations(), { data: meetings = [] } = useMeetings();
  const unread = convs.filter((c) => c.unread > 0), pending = meetings.filter((m) => m.kind === "SCHEDULED" && m.myResponse === "PENDING" && m.state === "SCHEDULED");
  const n = unread.length + pending.length;
  return (
    <div ref={ref} className="relative">
      <button className="icon-btn relative" onClick={() => setOpen(!open)} aria-expanded={open} aria-label={n ? t`Notifications : ${n}` : t("Notifications")}><Bell className="h-5 w-5" />{n > 0 && <span className="absolute right-2 top-2 h-2.5 w-2.5 rounded-full bg-red-500 ring-2 ring-surface" />}</button>
      {open && (
        <div className="absolute right-0 top-12 z-30 max-h-[70vh] w-[min(88vw,340px)] overflow-y-auto rounded-xl border border-line bg-surface p-1.5 shadow-xl">
          {pending.map((m) => <Link key={m.id} href="/reunions" onClick={() => setOpen(false)} className="flex gap-3 rounded-lg px-3 py-2.5 text-sm hover:bg-surface-muted"><CalendarDays className="mt-0.5 h-4 w-4 shrink-0 text-link" /><span><b className="font-semibold">{m.title}</b><span className="block text-xs text-ink-muted">{range(m.startAt, m.durationMin)}{" "}{t("· réponse attendue")}</span></span></Link>)}
          {unread.map((c) => <Link key={c.id} href={`/messages/${c.id}`} onClick={() => setOpen(false)} className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm hover:bg-surface-muted">{c.kind === "DM" ? <Avatar name={c.name} id={peerId(c, me.membershipId)} size={24} /> : c.kind === "GROUP" ? <GroupIcon size={24} /> : <Hash className="h-4 w-4 text-link" />}<span className="flex-1 truncate font-semibold">{c.name}</span><span className="text-xs text-ink-muted">{c.unread > 1 ? t`${c.unread} non lus` : t("1 non lu")}</span></Link>)}
          {!n && <p className="px-3 py-6 text-center text-sm text-ink-muted">{t("Vous êtes à jour.")}</p>}
        </div>
      )}
    </div>
  );
}

function Topbar({ onMenu }: { onMenu: () => void }) {
  const { me, refreshMe } = useApp(), [dark, setDark] = useState(false), [open, setOpen] = useState(false), ref = useDismiss(open, () => setOpen(false));
  useEffect(() => setDark(document.documentElement.classList.contains("dark")), []);
  const theme = () => { const d = !dark; setDark(d); document.documentElement.classList.toggle("dark", d); try { localStorage.setItem("jigi-theme", d ? "dark" : "light"); } catch { /* stockage refusé */ } };
  const status = me.presence === "BUSY" ? "busy" : me.presence === "DND" ? "dnd" : "online";
  return (
    <header className="flex h-16 shrink-0 items-center gap-2 border-b border-line bg-surface px-3 md:px-6">
      <button className="icon-btn lg:hidden" onClick={onMenu} aria-label={t("Ouvrir le menu")}><Menu className="h-5 w-5" /></button>
      <span className="lg:hidden"><Logo /></span>
      <GlobalSearch />
      <div className="ml-auto flex items-center gap-1">
        <button className="icon-btn" onClick={theme} aria-label={dark ? t("Passer au thème clair") : t("Passer au thème sombre")}>{dark ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}</button>
        <Notifications />
        <div ref={ref} className="relative ml-1 md:border-l md:border-line md:pl-3">
          <button className="flex items-center gap-3 rounded-lg p-1 text-left hover:bg-surface-muted" onClick={() => setOpen(!open)} aria-expanded={open} aria-label={t("Menu du profil")}><Avatar name={me.user.name} photo={me.user.photo} presence={status} size={36} /><span className="hidden leading-tight sm:block"><span className="block text-sm font-semibold">{me.user.name}</span><span className="block text-xs text-ink-muted">{t(ROLE_LABEL[me.role])}</span></span><ChevronDown className="hidden h-4 w-4 text-ink-muted sm:block" /></button>
          {open && (
            <div className="absolute right-0 top-12 z-30 w-64 rounded-xl border border-line bg-surface p-1.5 shadow-xl">
              <p className="truncate px-3 pb-2 pt-1 text-xs text-ink-muted">{me.user.email ?? formatPhone(me.user.phone!)}</p>
              {([["AUTO", "online"], ["BUSY", "busy"], ["DND", "dnd"]] as const).map(([value, k]) => <button key={value} className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm hover:bg-surface-muted" onClick={async () => { await api("/me", "PATCH", { presence: value }); refreshMe(); setOpen(false); }}><span className={cn("h-2.5 w-2.5 rounded-full", PRESENCE[k].color)} /><span className="flex-1 text-left">{t(PRESENCE[k].label)}</span>{me.presence === value && <Check className="h-4 w-4 text-link" />}</button>)}
              <div className="my-1 border-t border-line" />
              <button className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm text-red-700 hover:bg-red-500/10 dark:text-red-300" onClick={async () => { await disablePush(true).catch(() => {}); await api("/auth/logout", "POST"); clearLocal(); location.assign("/connexion"); }}><LogOut className="h-4 w-4" />{t("Se déconnecter")}</button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}

/** Appel en cours lancé par quelqu'un d'autre. Le mode « ne pas déranger » le tait. */
function IncomingCall() {
  const { me } = useApp(), { data = [] } = useMeetings(), [seen, setSeen] = useState<string[]>([]);
  const call: MeetingDto | undefined = me.presence === "DND" ? undefined : data.find((m) => m.kind === "CALL" && m.state === "LIVE" && !m.isHost && !seen.includes(m.id));
  if (!call) return null;
  const hide = () => setSeen((s) => [...s, call.id]);
  return (
    <div role="alert" className="fixed inset-x-3 bottom-20 z-50 flex items-center gap-3 rounded-2xl bg-navy-900 p-4 text-white shadow-2xl sm:left-auto sm:right-6 sm:w-[360px] lg:bottom-6">
      <span className="grid h-11 w-11 animate-pulse place-items-center rounded-full bg-accent-600"><Phone className="h-5 w-5" /></span>
      <span className="min-w-0 flex-1"><b className="block truncate font-semibold">{call.hostName}</b><span className="block truncate text-sm text-slate-300">{call.title} · {time(call.startAt)}</span></span>
      <a href={`/r/${call.code}`} onClick={hide} className="btn bg-accent-600 px-3 text-white hover:brightness-110">{t("Rejoindre")}</a>
      <button onClick={hide} aria-label={t("Ignorer l'appel")} className="p-1 text-slate-300 hover:text-white"><X className="h-5 w-5" /></button>
    </div>
  );
}

function BottomNav({ onMore }: { onMore: () => void }) {
  const path = usePathname(), { data: convs = [] } = useConversations();
  if (/^\/messages\/.+/.test(path)) return null; // place au clavier et au champ de saisie
  const item = "relative flex flex-1 flex-col items-center gap-0.5 rounded-lg py-1.5 text-[11px] font-medium";
  return (
    <nav className="flex shrink-0 gap-1 border-t border-line bg-surface px-2 pt-1 lg:hidden" style={{ paddingBottom: "max(.25rem, env(safe-area-inset-bottom))" }} aria-label={t("Navigation mobile")}>
      {NAV.slice(0, 3).map((n) => <Link key={n.href} href={n.href} className={cn(item, active(path, n.href) ? "bg-tint text-link" : "text-ink-muted")}><n.icon className="h-5 w-5" />{t(n.label)}{n.href === "/messages" && <span className="absolute left-1/2 top-0 ml-1.5"><Badge n={convs.reduce((s, c) => s + c.unread, 0)} /></span>}</Link>)}
      <button className={cn(item, "text-ink-muted")} onClick={onMore}><LayoutGrid className="h-5 w-5" />{t("Plus")}</button>
    </nav>
  );
}

export function Shell({ me, children }: { me: MeDto; children: React.ReactNode }) {
  const [menu, setMenu] = useState(false);
  return (
    <AppProvider me={me}>
      <Sidebar open={menu} onClose={() => setMenu(false)} />
      <div className="flex h-dvh flex-col lg:pl-[260px]"><Topbar onMenu={() => setMenu(true)} /><main className="min-h-0 flex-1 overflow-y-auto">{children}</main><BottomNav onMore={() => setMenu(true)} /></div>
      <IncomingCall />
    </AppProvider>
  );
}

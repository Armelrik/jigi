"use client";
import { Eye, EyeOff, Users, X } from "lucide-react";
import { createContext, useContext, useEffect, useRef, useState } from "react";
import { initials } from "@/domain/text";
import type { PresenceStatus } from "@/lib/types";
import { cn } from "@/lib/cn";
import { t } from "@/lib/i18n";

const HUES = ["#1f56e0", "#0f766e", "#9333ea", "#b45309", "#be185d", "#0369a1", "#4d7c0f", "#b91c1c"];
const hue = (s: string) => HUES[[...s].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7) % HUES.length];
export const PRESENCE: Record<PresenceStatus, { label: string; color: string }> = {
  online: { label: "Disponible", color: "bg-accent-500" }, busy: { label: "Occupé", color: "bg-amber-500" }, dnd: { label: "Ne pas déranger", color: "bg-red-500" }, offline: { label: "Hors ligne", color: "bg-slate-400" },
};
/** Photos des membres de l'espace, par identifiant de membre. */
export const Photos = createContext<Map<string, string>>(new Map());
/** `id` : membre, dont la photo est cherchée ; `photo` : image déjà connue. Les initiales restent dessous si elle manque. */
export function Avatar({ name, id, photo, presence, size = 40 }: { name: string; id?: string; photo?: string | null; presence?: PresenceStatus; size?: number }) {
  const known = useContext(Photos).get(id ?? ""), src = photo ?? known, [failed, setFailed] = useState("");
  return (
    <span className="relative inline-grid shrink-0 place-items-center rounded-full font-semibold text-white" style={{ width: size, height: size, background: hue(name), fontSize: size * 0.36 }}>
      <span aria-hidden>{initials(name)}</span>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {src && src !== failed && <img src={`/api/v1/pictures/${src}`} alt="" loading="lazy" decoding="async" onError={() => setFailed(src)} className="absolute inset-0 h-full w-full rounded-full object-cover" />}
      {presence && <span title={t(PRESENCE[presence].label)} className={cn("absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full ring-2 ring-surface", PRESENCE[presence].color)}><span className="sr-only">{t(PRESENCE[presence].label)}</span></span>}
    </span>
  );
}
export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = ref.current; d?.showModal(); return () => d?.close(); }, []);
  return (
    <dialog ref={ref} onCancel={(e) => { e.preventDefault(); onClose(); }} onMouseDown={(e) => { if (e.target === ref.current) onClose(); }} aria-label={title}
      className="m-auto w-[min(94vw,480px)] rounded-2xl border border-line bg-surface p-0 text-ink shadow-2xl backdrop:bg-navy-950/60">
      <div className="max-h-[85dvh] overflow-y-auto p-5">
        <div className="mb-4 flex items-center justify-between"><h2 className="font-display text-lg font-bold">{title}</h2><button type="button" onClick={onClose} className="icon-btn -mr-2" aria-label={t("Fermer")}><X className="h-5 w-5" /></button></div>
        {children}
      </div>
    </dialog>
  );
}
export const Field = ({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) => (
  <label className="block text-sm"><span className="mb-1.5 block font-medium">{label}</span>{children}{hint && <span className="mt-1 block text-xs text-ink-muted">{hint}</span>}</label>
);
/** Mot de passe masqué, que la personne peut afficher pour se relire. */
export function PasswordInput(p: Omit<React.ComponentProps<"input">, "type" | "className">) {
  const [show, setShow] = useState(false), label = show ? t("Masquer le mot de passe") : t("Afficher le mot de passe"), Icon = show ? EyeOff : Eye;
  return <span className="relative block"><input {...p} type={show ? "text" : "password"} autoCapitalize="none" autoCorrect="off" spellCheck={false} className="field pr-12" /><button type="button" className="absolute inset-y-0 right-0 grid w-12 place-items-center rounded-lg text-ink-muted hover:text-ink" aria-label={label} title={label} onClick={() => setShow(!show)}><Icon className="h-5 w-5" /></button></span>;
}
export const ErrorNote = ({ children }: { children?: React.ReactNode }) => (children ? <p role="alert" className="rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-700 dark:text-red-300">{children}</p> : null);
export const Empty = ({ icon: Icon, title, children }: { icon: React.ComponentType<{ className?: string }>; title: string; children?: React.ReactNode }) => (
  <div className="flex flex-col items-center gap-2 px-6 py-12 text-center"><span className="grid h-12 w-12 place-items-center rounded-full bg-tint text-link"><Icon className="h-6 w-6" /></span><p className="font-semibold">{title}</p><div className="max-w-sm text-sm text-ink-muted">{children}</div></div>
);
export const Badge = ({ n, strong }: { n: number; strong?: boolean }) => (n > 0 ? <span className={cn("min-w-5 rounded-full px-1.5 text-center text-[11px] font-semibold leading-5 text-white", strong ? "bg-red-600" : "bg-brand-600")}>{n > 99 ? "99+" : n}</span> : null);

export function GroupIcon({ size = 40 }: { size?: number }) {
  return <span className="grid shrink-0 place-items-center rounded-full bg-tint text-link" style={{ width: size, height: size }} aria-hidden><Users style={{ width: size * 0.5, height: size * 0.5 }} /></span>;
}
/** Logo du client sur fond clair, lisible aussi en thème sombre. Il accompagne Jigi, sans le remplacer. */
export function OrgLogo({ src, className }: { src: string; className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt={t("Logo de l'entreprise")} className={cn("shrink-0 rounded-lg bg-white object-contain", className)} />;
}

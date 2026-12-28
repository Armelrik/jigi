"use client";
import { useEffect, useRef, useState, type RefObject } from "react";
import { Smile } from "lucide-react";
import { cn } from "@/lib/cn";
import { t } from "@/lib/i18n";

const ALL = ["😀", "😂", "😊", "😍", "😉", "😎", "🤔", "😅", "😢", "😮", "😡", "😴", "🥳", "🤝", "👍", "👎", "👏", "🙏", "💪", "👋", "👌", "🙌", "👀", "✌️", "❤️", "🔥", "⭐", "🎉", "✅", "❌", "⚠️", "💡", "📌", "📎", "📅", "⏰", "💰", "📈", "🚀", "☕"];

/** Bouton et palette : l'émoticône s'insère à l'endroit du curseur. */
export function EmojiButton({ box, value, max, onChange, className }: { box: RefObject<HTMLTextAreaElement | HTMLInputElement | null>; value: string; max: number; onChange: (v: string) => void; className?: string }) {
  const [open, setOpen] = useState(false), root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const out = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); }, esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", out); document.addEventListener("keydown", esc); return () => { document.removeEventListener("pointerdown", out); document.removeEventListener("keydown", esc); };
  }, [open]);
  const add = (e: string) => {
    const b = box.current, from = b?.selectionStart ?? value.length, to = b?.selectionEnd ?? from, next = value.slice(0, from) + e + value.slice(to); if (next.length > max) return;
    onChange(next); requestAnimationFrame(() => b?.setSelectionRange(from + e.length, from + e.length));
  };
  return (
    <div ref={root} className={cn("absolute bottom-0 right-0", className)}>
      <button type="button" className="grid h-[46px] w-11 place-items-center rounded-lg text-ink-muted hover:text-ink" onClick={() => setOpen(!open)} aria-expanded={open} aria-label={t("Émoticônes")} title={t("Émoticônes")}><Smile className="h-5 w-5" /></button>
      {open && <div role="group" aria-label={t("Choisir une émoticône")} className="absolute bottom-full right-0 z-30 mb-2 grid w-[17.5rem] max-w-[80vw] grid-cols-7 rounded-xl border border-line bg-surface p-2 shadow-xl">{ALL.map((e) => <button key={e} type="button" className="grid aspect-square place-items-center rounded-lg text-xl hover:bg-surface-muted" onClick={() => add(e)} aria-label={e}>{e}</button>)}</div>}
    </div>
  );
}

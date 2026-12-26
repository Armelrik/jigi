const day = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
export function dayLabel(iso: string, now = new Date()): string {
  const d = new Date(iso), diff = Math.round((day(d) - day(now)) / 86_400_000);
  if (diff === 0) return "Aujourd'hui";
  if (diff === 1) return "Demain";
  if (diff === -1) return "Hier";
  return d.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", ...(d.getFullYear() !== now.getFullYear() ? { year: "numeric" as const } : {}) });
}
export const time = (iso: string | Date) => new Date(iso).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
export const range = (iso: string, min: number) => `${dayLabel(iso)} · ${time(iso)} – ${time(new Date(new Date(iso).getTime() + min * 60_000))}`;

import { locale, t } from "@/lib/i18n";
const day = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
export function dayLabel(iso: string, now = new Date()): string {
  const d = new Date(iso), diff = Math.round((day(d) - day(now)) / 86_400_000);
  if (diff === 0) return t("Aujourd'hui");
  if (diff === 1) return t("Demain");
  if (diff === -1) return t("Hier");
  return d.toLocaleDateString(locale(), { weekday: "long", day: "numeric", month: "long", ...(d.getFullYear() !== now.getFullYear() ? { year: "numeric" as const } : {}) });
}
export const time = (iso: string | Date) => new Date(iso).toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" });
export const range = (iso: string, min: number) => `${dayLabel(iso)} · ${time(iso)} – ${time(new Date(new Date(iso).getTime() + min * 60_000))}`;
/** Valeur d'un champ date et heure, dans le fuseau de l'appareil. */
export const localInput = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);

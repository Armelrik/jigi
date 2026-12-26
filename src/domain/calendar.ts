import { localDay, weekday, zonedInstant } from "./daily";

/** Jours civils de l'appareil : on additionne des jours, jamais des heures, pour traverser les changements d'heure. */
export const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
export const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const monday = (d: Date) => addDays(d, -((d.getDay() + 6) % 7));
/** Semaines complètes, du lundi au dimanche, qui couvrent le mois. */
export function monthGrid(d: Date): Date[] {
  const start = monday(new Date(d.getFullYear(), d.getMonth(), 1)), last = new Date(d.getFullYear(), d.getMonth() + 1, 0), out: Date[] = [];
  for (let day = start; day <= last || out.length % 7; day = addDays(day, 1)) out.push(day);
  return out;
}
export const weekGrid = (d: Date) => Array.from({ length: 7 }, (_, i) => addDays(monday(d), i));
/** Mois suivant ou précédent sans débordement : le 31 janvier mène au 28 février. */
export const addMonths = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth() + n, Math.min(d.getDate(), new Date(d.getFullYear(), d.getMonth() + n + 1, 0).getDate()));

export type Repeat = "WORKDAYS" | "WEEKLY" | "BIWEEKLY";
export const REPEAT_MAX = 26;
/** Dates d'une réunion répétée. L'heure locale reste la même, changement d'heure compris. */
export function occurrences(start: Date, repeat: Repeat, count: number, timeZone: string): Date[] {
  const day = localDay(start, timeZone), time = new Intl.DateTimeFormat("fr-FR", { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(start), out = [start];
  for (let n = 1; out.length < Math.min(count, REPEAT_MAX); n++) {
    const d = new Date(Date.parse(`${day}T00:00:00Z`) + n * (repeat === "WORKDAYS" ? 1 : repeat === "WEEKLY" ? 7 : 14) * 86_400_000).toISOString().slice(0, 10);
    if (repeat !== "WORKDAYS" || weekday(d) < 6) out.push(zonedInstant(d, time, timeZone));
  }
  return out;
}

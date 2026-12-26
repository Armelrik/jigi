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

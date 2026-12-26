import { z } from "zod";
export const Email = z.string().trim().toLowerCase().max(200).pipe(z.email("Adresse e-mail invalide."));
export const Name = (what: string) => z.string().trim().min(2, `Indiquez ${what}.`).max(80, "Texte trop long.");
/** Date de calendrier réelle : « 2027-02-30 » est refusé. */
export const Day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date invalide.").refine((d) => { const t = new Date(`${d}T00:00:00Z`); return !Number.isNaN(t.getTime()) && t.toISOString().startsWith(d); }, "Date invalide.");
export const TimeZone = z.string().max(60).refine((t) => { try { new Intl.DateTimeFormat("fr", { timeZone: t }); return true; } catch { return false; } }, "Fuseau horaire inconnu.");
export const DailySettings = z.object({
  days: z.array(z.number().int().min(1).max(7)).min(1, "Choisissez au moins un jour.").max(7).transform((d) => [...new Set(d)].sort()), dueTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Heure invalide."), timezone: TimeZone,
  questions: z.array(z.string().trim().min(1, "Une question est vide.").max(200)).min(1, "Gardez au moins une question.").max(6),
});
export const ActionFields = z.object({ title: z.string().trim().min(1, "Décrivez l'action.").max(200), assigneeId: z.uuid("Choisissez un responsable."), dueOn: Day.nullish() });

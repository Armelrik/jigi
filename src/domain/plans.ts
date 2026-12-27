/** Offres et droits. Les limites sont vérifiées par le serveur, jamais d'après l'affichage du navigateur. */
export type PlanCode = "FREE" | "TEAM" | "BUSINESS" | "ENTERPRISE";

export interface Entitlements {
  name: string;
  /** Membres actifs de l'organisation ; null = selon contrat. */
  members: number | null;
  /** Participants simultanés dans une salle. */
  room: number;
  /** Minutes-participants par mois (une minute connectée par personne, invités compris). */
  minutes: number | null;
  /** Durée maximale d'une réunion, en minutes. */
  maxDuration: number;
  /** Fichiers joints, en octets ; null = selon contrat. */
  storage: number | null;
  /** Minutes de réunion enregistrées par mois ; 0 = non inclus, null = selon contrat. */
  recording: number | null;
  /** Fonctions d'IA, si un administrateur les active. */
  ai: boolean;
}

const MB = 1024 * 1024;
export const PLANS: Record<PlanCode, Entitlements> = {
  FREE: { name: "Free", members: 5, room: 5, minutes: 150, maxDuration: 40, storage: 250 * MB, recording: 0, ai: false },
  TEAM: { name: "Team", members: 10, room: 20, minutes: 2000, maxDuration: 240, storage: 5 * 1024 * MB, recording: 300, ai: true },
  BUSINESS: { name: "Business", members: 30, room: 20, minutes: 6000, maxDuration: 480, storage: 20 * 1024 * MB, recording: 1200, ai: true },
  ENTERPRISE: { name: "Enterprise", members: null, room: 50, minutes: null, maxDuration: 720, storage: null, recording: null, ai: true },
};

/** Prix publics, en FCFA HT par mois. Sans Kudi : offre Team, 10 utilisateurs compris. Avec Kudi Business ou Agency : option de l'abonnement. */
export const PRICES = { company: 30_000, companyUsers: 10, extraUser: 2_500, kudiOption: 25_000 } as const;

/** Offre Jigi ouverte par une offre Kudi : Starter → Free, option Business/Agency → Team, incluse dans Premium et Enterprise. */
export function planFromKudi(kudiPlan: string | null, optionActive: boolean): PlanCode {
  if (kudiPlan === "ENTERPRISE") return "ENTERPRISE";
  if (kudiPlan === "PREMIUM") return "BUSINESS";
  return optionActive ? "TEAM" : "FREE";
}

/** Limite de membres : celle de Kudi si l'organisation y est liée, sinon celle de l'offre. */
export function memberLimit(plan: PlanCode, override: number | null): number | null {
  return override ?? PLANS[plan].members;
}

export type QuotaLevel = "ok" | "notice" | "warning" | "reached";
export function quotaLevel(used: number, limit: number | null): QuotaLevel {
  if (limit === null) return "ok";
  const pct = (used / limit) * 100;
  return pct >= 100 ? "reached" : pct >= 90 ? "warning" : pct >= 70 ? "notice" : "ok";
}

/** Minutes facturées pour une présence : toute minute entamée compte. */
export function billedMinutes(joinedAt: Date, leftAt: Date): number {
  return Math.max(1, Math.ceil((leftAt.getTime() - joinedAt.getTime()) / 60_000));
}

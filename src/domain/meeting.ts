/** Règles d'accès aux réunions, sans base ni réseau. */
export type JoinDecision = "host" | "direct" | "lobby" | "refused";

export interface JoinFacts {
  state: "SCHEDULED" | "LIVE" | "ENDED" | "CANCELED";
  locked: boolean;
  lobby: boolean;
  /** null = invité externe. */
  member: { isHost: boolean; isInvited: boolean } | null;
  previous: "WAITING" | "ADMITTED" | "DENIED" | "REMOVED" | null;
}

/**
 * Qui entre, qui attend, qui est refusé :
 * - l'hôte entre toujours, une personne exclue ou refusée jamais ;
 * - une personne invitée ou déjà admise entre directement, même si la salle est verrouillée après son admission ;
 * - les autres (invités externes, collègues non conviés) passent par la salle d'attente. Un collègue non convié y passe
 *   toujours ; un invité externe peut entrer directement seulement si l'hôte a désactivé la salle d'attente.
 */
export function decideJoin(f: JoinFacts): JoinDecision {
  if (f.state === "ENDED" || f.state === "CANCELED") return "refused";
  if (f.member?.isHost) return "host";
  if (f.previous === "REMOVED" || f.previous === "DENIED") return "refused";
  if (f.previous === "ADMITTED") return "direct";
  if (f.locked) return "refused";
  if (f.member) return f.member.isInvited ? "direct" : "lobby";
  return f.lobby ? "lobby" : "direct";
}

/** Une réunion planifiée s'ouvre 15 minutes avant l'heure, sauf pour son hôte. */
export const EARLY_MINUTES = 15;
export function tooEarly(startAt: Date, now: Date): boolean {
  return startAt.getTime() - now.getTime() > EARLY_MINUTES * 60_000;
}

/** Durée maximale de l'offre atteinte. */
export function overtime(startedAt: Date | null, maxMinutes: number, now: Date): boolean {
  return !!startedAt && now.getTime() - startedAt.getTime() >= maxMinutes * 60_000;
}

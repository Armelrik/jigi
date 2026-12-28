import "server-only";
import { after } from "next/server";
import type { ScheduledDto } from "@/lib/types";
import type { ScheduledMessage } from "@/generated/prisma/client";
import { access, sendMessage } from "./chat";
import { withTenant, type Tx } from "./db";
import { ApiError, forbidden, notFound } from "./http";
import type { AppSession } from "./session";
import { wakeAt } from "./wake";

const MIN = 60_000, YEAR = 366 * 86_400_000, MAX = 50, last = new Map<string, number>();
const dto = (r: ScheduledMessage): ScheduledDto => ({ id: r.id, body: r.body, sendAt: r.sendAt.toISOString(), failed: r.failed });

/** Seul l'auteur voit ses messages programmés. */
export async function listScheduled(tx: Tx, s: AppSession, conversationId: string) {
  await access(tx, s, conversationId);
  return (await tx.scheduledMessage.findMany({ where: { conversationId, senderId: s.membershipId }, orderBy: { sendAt: "asc" } })).map(dto);
}
export async function schedule(tx: Tx, s: AppSession, conversationId: string, p: { body: string; sendAt: string }) {
  const { member } = await access(tx, s, conversationId), sendAt = new Date(p.sendAt), wait = sendAt.getTime() - Date.now();
  if (!member) throw forbidden("Rejoignez le canal d'abord.");
  if (!(wait > 0)) throw new ApiError(422, "past", "Choisissez une date à venir.");
  if (wait > YEAR) throw new ApiError(422, "far", "Choisissez une date dans les douze prochains mois.");
  if ((await tx.scheduledMessage.count({ where: { senderId: s.membershipId } })) >= MAX) throw new ApiError(409, "full", "Vous avez déjà 50 messages programmés.");
  // Repère perdu : l'activité d'un membre reste là pour rattraper l'envoi.
  after(async () => { try { await wakeAt(sendAt, s.tenantId); } catch (e) { console.error(JSON.stringify({ at: "wake", error: (e as Error).name })); } });
  return dto(await tx.scheduledMessage.create({ data: { tenantId: s.tenantId, conversationId, senderId: s.membershipId, body: p.body, sendAt } }));
}
/** Annule, ou envoie tout de suite. */
export async function settle(tx: Tx, s: AppSession, id: string, now: boolean) {
  const { count } = await tx.scheduledMessage.updateMany({ where: { id, senderId: s.membershipId }, data: { failed: false } });
  if (!count) throw notFound("Message programmé"); // déjà parti, ou celui d'un autre
  const row = await tx.scheduledMessage.delete({ where: { id } });
  if (now) await sendMessage(tx, s, row.conversationId, { clientId: row.id, body: row.body });
}

/**
 * Envoie ce qui est arrivé à échéance. La tâche planifiée le fait à l'heure dite ; l'activité d'un membre sert de rattrapage.
 * Le verrou de ligne et l'identifiant réutilisé garantissent un envoi unique.
 */
export async function dispatch(tenantId: string) { while (await one(tenantId)); }
export function dispatchLater(tenantId: string) {
  if (Date.now() - (last.get(tenantId) ?? 0) < MIN / 4) return;
  if (last.size > 5000) last.clear();
  last.set(tenantId, Date.now());
  after(async () => { try { await dispatch(tenantId); } catch (e) { console.error(JSON.stringify({ at: "scheduled", error: (e as Error).name })); } });
}
async function one(tenantId: string): Promise<boolean> {
  let id: string | undefined;
  try {
    return await withTenant(tenantId, async (tx) => {
      id = (await tx.$queryRaw<{ id: string }[]>`SELECT id FROM scheduled_messages WHERE send_at <= now() AND NOT failed ORDER BY send_at LIMIT 1 FOR UPDATE SKIP LOCKED`)[0]?.id;
      if (!id) return false;
      const row = await tx.scheduledMessage.delete({ where: { id } }), m = await tx.membership.findUnique({ where: { id: row.senderId }, include: { user: true } });
      if (m?.status !== "ACTIVE") return true; // l'auteur a quitté l'espace : son message ne part pas
      // Droits revérifiés à l'heure de l'envoi, au nom de l'auteur.
      const s = { userId: m.userId, membershipId: m.id, tenantId, role: m.role, locale: m.user.locale, name: m.user.displayName } as AppSession;
      if (!(await access(tx, s, row.conversationId)).member) throw forbidden();
      await sendMessage(tx, s, row.conversationId, { clientId: row.id, body: row.body });
      return true;
    });
  } catch (e) {
    if (!(e instanceof ApiError) || !id) throw e;
    await withTenant(tenantId, (tx) => tx.scheduledMessage.updateMany({ where: { id }, data: { failed: true } }));
    return true;
  }
}

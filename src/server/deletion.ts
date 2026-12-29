import "server-only";
import { leaveEverything } from "./groups";
import { db, withTenant, withUser } from "./db";
import { ApiError, forbidden } from "./http";
import { wipeAll } from "./recordings";
import { evictMember } from "./meetings";
import { confirmIdentity } from "./security";
import type { AppSession } from "./session";
import { objectKey, removeObject, storageConfig } from "./storage";

/** Efface un espace et tout son contenu. Les fichiers d'abord : s'il en reste un, rien d'autre n'est supprimé. */
export async function deleteOrganization(s: AppSession, name: string, password?: string) {
  if (s.role !== "OWNER") throw forbidden("Seul le propriétaire peut supprimer l'espace.");
  await confirmIdentity(s, password);
  if (name.trim() !== s.tenantName) throw new ApiError(422, "name", "Le nom saisi ne correspond pas à celui de l'espace.");
  if (storageConfig()) await wipeAll(s.tenantId);
  const members = await withTenant(s.tenantId, (tx) => tx.membership.findMany({ where: { status: "ACTIVE" }, select: { id: true } }));
  for (const m of members) await evictMember(s.tenantId, m.id);
  if (storageConfig()) for (const start = Date.now(); ;) {
    const rows = await withTenant(s.tenantId, (tx) => tx.file.findMany({ select: { id: true }, take: 50 }));
    if (!rows.length) break;
    const done = (await Promise.all(rows.map(({ id }) => removeObject(objectKey(s.tenantId, id)).then(() => id, () => null)))).filter((x) => x !== null);
    await withTenant(s.tenantId, (tx) => tx.file.deleteMany({ where: { id: { in: done } } }));
    if (!done.length || Date.now() - start > 40_000) throw new ApiError(503, "partial", "Tous les fichiers n'ont pas encore pu être effacés. Relancez la suppression pour la terminer.");
  }
  await withTenant(s.tenantId, async (tx) => { await tx.message.deleteMany(); await tx.organization.delete({ where: { id: s.tenantId } }); });
}

/** Efface l'identité d'une personne. Ses messages restent aux conversations de l'entreprise, sous « Ancien membre ». */
export async function deleteAccount(s: AppSession, password?: string) {
  await confirmIdentity(s, password);
  const mine = await withUser(s.userId, (tx) => tx.membership.findMany({ where: { userId: s.userId } }));
  if (mine.some((m) => m.role === "OWNER" && m.status === "ACTIVE")) throw new ApiError(409, "owner", "Vous êtes propriétaire d'un espace. Transférez-le à un collègue ou supprimez-le d'abord.");
  for (const m of mine) {
    await withTenant(m.tenantId, async (tx) => {
      await tx.membership.update({ where: { id: m.id }, data: { status: "REVOKED", title: null } });
      await tx.fieldReport.updateMany({ where: { message: { is: { senderId: m.id } } }, data: { latitude: null, longitude: null, accuracy: null } });
      await tx.attendee.updateMany({ where: { membershipId: m.id }, data: { displayName: "Ancien membre" } });
      await leaveEverything(tx, [m.id]);
    });
    await evictMember(m.tenantId, m.id);
  }
  await db().$transaction([
    db().session.deleteMany({ where: { userId: s.userId } }), db().userToken.deleteMany({ where: { userId: s.userId } }), db().externalIdentity.deleteMany({ where: { userId: s.userId } }), db().pushSubscription.deleteMany({ where: { userId: s.userId } }),
    db().user.update({ where: { id: s.userId }, data: { email: `supprime-${s.userId}@jigi.invalid`, phone: null, phoneVerifiedAt: null, displayName: "Ancien membre", passwordHash: null, emailVerifiedAt: null, totpSecret: null, totpEnabledAt: null, recoveryCodes: [], avatar: null } }),
  ]);
}

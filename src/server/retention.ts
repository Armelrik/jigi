import "server-only";
import { after } from "next/server";
import { withTenant } from "./db";
import { sweep } from "./files";
import { expireRecordings } from "./recordings";
import { storageConfig } from "./storage";

const last = new Map<string, number>(), BATCH = 500;
/** Applique la durée de conservation choisie par l'espace, au plus une fois par heure et par serveur, quand un membre est actif. */
export function expireLater(tenantId: string) {
  if (Date.now() - (last.get(tenantId) ?? 0) < 3_600_000) return;
  if (last.size > 5000) last.clear();
  last.set(tenantId, Date.now());
  after(async () => { try { await expire(tenantId); } catch (e) { console.error(JSON.stringify({ at: "retention", error: (e as Error).name })); } });
}
async function expire(tenantId: string) {
  if (storageConfig()) await expireRecordings(tenantId);
  // Réponses vocales du Daily : elles suivent la même durée que les autres fichiers.
  const spoken = await withTenant(tenantId, async (tx) => {
    const { retentionDays: days } = await tx.organization.findUniqueOrThrow({ where: { id: tenantId }, select: { retentionDays: true } });
    return days ? (await tx.file.updateMany({ where: { dailyRunId: { not: null }, createdAt: { lt: new Date(Date.now() - days * 86_400_000) } }, data: { state: "TRASH", dailyRunId: null } })).count : 0;
  });
  if (storageConfig()) for (let i = 0; i < spoken; i += 25) await sweep(tenantId);
  await withTenant(tenantId, async (tx) => {
    const { retentionDays: days } = await tx.organization.findUniqueOrThrow({ where: { id: tenantId }, select: { retentionDays: true } });
    if (days) await tx.meetingMessage.deleteMany({ where: { createdAt: { lt: new Date(Date.now() - days * 86_400_000) } } });
  });
  for (let round = 0; round < 10; round++) {
    const { gone, files } = await withTenant(tenantId, async (tx) => {
      const { retentionDays: days } = await tx.organization.findUniqueOrThrow({ where: { id: tenantId }, select: { retentionDays: true } });
      if (!days) return { gone: 0, files: 0 };
      const ids = (await tx.message.findMany({ where: { createdAt: { lt: new Date(Date.now() - days * 86_400_000) } }, select: { id: true }, orderBy: { createdAt: "asc" }, take: BATCH })).map((m) => m.id);
      if (!ids.length) return { gone: 0, files: 0 };
      // Les fichiers quittent d'abord le message : la corbeille les efface ensuite du stockage.
      const f = await tx.file.updateMany({ where: { messageId: { in: ids } }, data: { state: "TRASH", messageId: null } });
      await tx.message.updateMany({ where: { replyToId: { in: ids } }, data: { replyToId: null } });
      return { gone: (await tx.message.deleteMany({ where: { id: { in: ids } } })).count, files: f.count };
    });
    if (files && storageConfig()) for (let i = 0; i < files; i += 25) await sweep(tenantId);
    if (gone < BATCH) return;
  }
}

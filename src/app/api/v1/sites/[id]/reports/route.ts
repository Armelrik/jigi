import { z } from "zod";
import { FILES_PER_MESSAGE } from "@/domain/files";
import { takenAt, tidy } from "@/domain/report";
import { sendMessage } from "@/server/chat";
import { withTenant } from "@/server/db";
import { authed, rateLimit } from "@/server/http";
import { openSite } from "@/server/sites";
const Body = z.object({
  clientId: z.uuid(), body: z.string().trim().max(4000).default(""), fileIds: z.array(z.uuid()).max(FILES_PER_MESSAGE).default([]), problem: z.boolean().default(false), takenAt: z.coerce.date().optional(),
  position: z.object({ latitude: z.number().min(-90).max(90), longitude: z.number().min(-180).max(180), accuracy: z.number().min(0).nullable() }).nullable().default(null),
}).refine((b) => b.body || b.fileIds.length, "Ajoutez une photo, une note vocale ou un texte.");
export const POST = authed(async ({ s, params, read }) => {
  const b = await read(Body);
  await rateLimit(`msg:${s.membershipId}`, 60, 1);
  return withTenant(s.tenantId, async (tx) => {
    // Un site archivé accepte encore un rapport resté sans réseau : le travail fait n'est pas perdu.
    const site = await openSite(tx, s, params.id!);
    return sendMessage(tx, s, site.conversationId, { clientId: b.clientId, body: b.body, fileIds: b.fileIds, report: { siteId: site.id, problem: b.problem, takenAt: takenAt(b.takenAt), position: b.position && tidy(b.position) } });
  });
});

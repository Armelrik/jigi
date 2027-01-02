import { z } from "zod";
import { db, withTenant } from "@/server/db";
import { emailEnabled } from "@/server/email";
import { ApiError, authed, rateLimit } from "@/server/http";
import { cancelMissedLater } from "@/server/missed";
import { fcmConfig, phoneEndpoint } from "@/server/fcm";
import { endpointAllowed, pushConfig } from "@/server/push";

const Endpoint = z.string().max(1000);
const Key = (bytes: number) => z.string().regex(/^[\w-]+={0,2}$/).refine((v) => Buffer.from(v, "base64url").length === bytes, "Clé d'appareil invalide.");

export const GET = authed(({ s }) => withTenant(s.tenantId, async (tx) => {
  const m = await tx.membership.findUniqueOrThrow({ where: { id: s.membershipId }, select: { notify: true, notifyPreview: true, notifyEmail: true } });
  return { publicKey: pushConfig()?.publicKey ?? null, android: !!fcmConfig(), notify: m.notify, preview: m.notifyPreview, email: emailEnabled() ? m.notifyEmail : null };
}));
export const PATCH = authed(async ({ s, read }) => {
  const b = await read(z.object({ notify: z.enum(["ALL", "DIRECT", "NONE"]).optional(), preview: z.boolean().optional(), email: z.boolean().optional() }));
  await withTenant(s.tenantId, (tx) => tx.membership.update({ where: { id: s.membershipId }, data: { notify: b.notify, notifyPreview: b.preview, notifyEmail: b.email } }));
  if (b.email === false || b.notify === "NONE") cancelMissedLater(s.tenantId, s.membershipId);
});
/** Associe cet appareil à la personne connectée. Un appareil n'appartient qu'à la dernière personne connectée dessus. */
export const POST = authed(async ({ s, read }) => {
  const b = await read(z.union([z.object({ endpoint: Endpoint, keys: z.object({ p256dh: Key(65), auth: Key(16) }) }), z.object({ /** Application Android : adresse donnée par Firebase. */ token: z.string().regex(/^[\w:-]{20,500}$/) })]));
  const phone = "token" in b, endpoint = phone ? phoneEndpoint(b.token) : b.endpoint, keys = phone ? { p256dh: "", auth: "" } : b.keys;
  if (phone ? !fcmConfig() : !pushConfig()) throw new ApiError(503, "unconfigured", "Les notifications ne sont pas encore configurées.");
  if (!phone && !endpointAllowed(endpoint)) throw new ApiError(422, "endpoint", "Service de notification non pris en charge.");
  await rateLimit(`push:${s.userId}`, 60, 60);
  const data = { userId: s.userId, sessionId: s.id, ...keys, seenAt: new Date() };
  await db().pushSubscription.upsert({ where: { endpoint }, create: { ...data, endpoint }, update: data });
  const extra = await db().pushSubscription.findMany({ where: { userId: s.userId }, orderBy: { seenAt: "desc" }, skip: 10, select: { id: true } });
  if (extra.length) await db().pushSubscription.deleteMany({ where: { id: { in: extra.map((x) => x.id) } } });
});
/** L'adresse complète est un secret connu du seul navigateur : elle suffit pour désinscrire l'appareil, même après un changement de compte. */
export const DELETE = authed(async ({ read }) => {
  const b = await read(z.object({ endpoint: Endpoint }));
  await db().pushSubscription.deleteMany({ where: { endpoint: b.endpoint } });
});

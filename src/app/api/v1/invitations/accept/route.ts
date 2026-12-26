import { z } from "zod";
import { hashPassword, passwordError, sha256 } from "@/server/crypto";
import { db, enterTenant, withLookup } from "@/server/db";
import { ApiError, clientIp, open, rateLimit } from "@/server/http";
import { pageLang } from "@/server/i18n";
import { addMember } from "@/server/org";
import { openSession } from "@/server/session";
import { Name } from "@/lib/schemas";

/** Le lien prouve l'accès à la boîte invitée. Un compte existant doit être connecté : l'adresse seule ne suffit pas. */
export const POST = open(async ({ s, read }) => {
  const b = await read(z.object({ token: z.string().max(100), name: Name("votre nom").optional(), password: z.string().optional() }));
  await rateLimit(`accept:${await clientIp()}`, 30, 60);
  const inv = await withLookup(sha256(b.token), (tx) => tx.invitation.findFirst({ where: { tokenHash: sha256(b.token) } }));
  if (!inv || inv.acceptedAt || inv.expiresAt < new Date()) throw new ApiError(410, "expired", "Cette invitation a expiré ou a déjà été utilisée.");
  const user = await db().user.findUnique({ where: { email: inv.email } });
  if (user && s?.userId !== user.id) throw new ApiError(409, "login_required", "Un compte existe déjà avec cette adresse : connectez-vous, puis rouvrez l'invitation.");
  let passwordHash: string | undefined;
  if (!user) {
    const err = !b.name ? "Indiquez votre nom." : passwordError(b.password ?? "");
    if (err) throw new ApiError(422, "invalid", err);
    passwordHash = await hashPassword(b.password!);
  }
  const locale = await pageLang(), userId = await db().$transaction(async (tx) => {
    const id = user?.id ?? (await tx.user.create({ data: { email: inv.email, displayName: b.name!, passwordHash, locale, emailVerifiedAt: new Date() } })).id;
    await enterTenant(tx, inv.tenantId);
    const { count } = await tx.invitation.updateMany({ where: { id: inv.id, acceptedAt: null }, data: { acceptedAt: new Date() } });
    if (!count) throw new ApiError(410, "expired", "Cette invitation a déjà été utilisée.");
    await addMember(tx, inv.tenantId, id, inv.role);
    return id;
  });
  if (s) await db().session.update({ where: { id: s.id }, data: { activeTenantId: inv.tenantId } });
  else await openSession(userId, inv.tenantId);
});

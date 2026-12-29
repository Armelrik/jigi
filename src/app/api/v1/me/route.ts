import { z } from "zod";
import type { MeDto } from "@/lib/types";
import { Name } from "@/lib/schemas";
import { listConversations } from "@/server/chat";
import { aiConfig } from "@/server/ai";
import { readAvatar } from "@/domain/avatar";
import { PLANS } from "@/domain/plans";
import { db, withTenant, withUser } from "@/server/db";
import { kudiConfig } from "@/server/env";
import { authed } from "@/server/http";
import { billingLater } from "@/server/billing";
import { rememberLang } from "@/server/i18n";
import { isOperator } from "@/server/operator";
import { mailMissedLater } from "@/server/missed";
import { recordingReady, resumeLater } from "@/server/recordings";
import { smsEnabled } from "@/server/sms";
import { expireLater } from "@/server/retention";
import { remindLater } from "@/server/reminders";
import { dispatchLater } from "@/server/scheduled";
import { storageConfig } from "@/server/storage";

export const GET = authed(async ({ s }): Promise<MeDto> => {
  dispatchLater(s.tenantId); remindLater(s.tenantId); expireLater(s.tenantId); mailMissedLater(s.tenantId); resumeLater(s.tenantId); billingLater(s.tenantId);
  const [operator, orgs, convs, org, pictures, user] = await Promise.all([
    isOperator(s.userId),
    withUser(s.userId, (tx) => tx.organization.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } })),
    withTenant(s.tenantId, (tx) => listConversations(tx, s)),
    withTenant(s.tenantId, (tx) => tx.organization.findUniqueOrThrow({ where: { id: s.tenantId }, select: { aiEnabled: true, plan: true, recordingEnabled: true } })),
    withTenant(s.tenantId, (tx) => tx.picture.findMany({ where: { OR: [{ membershipId: null }, { membershipId: s.membershipId }] }, select: { id: true, membershipId: true } })),
    db().user.findUniqueOrThrow({ where: { id: s.userId }, select: { avatar: true } }),
  ]);
  return {
    user: { id: s.userId, name: s.name, email: s.email, emailVerified: s.emailVerified, phone: s.phone, phoneVerified: s.phoneVerified, locale: s.locale, photo: pictures.find((p) => p.membershipId)?.id ?? null, avatar: user.avatar }, membershipId: s.membershipId, role: s.role, title: s.title, presence: s.presence,
    org: { id: s.tenantId, name: s.tenantName, plan: s.plan, timezone: s.timezone, kudi: s.kudiLinked, logo: pictures.find((p) => !p.membershipId)?.id ?? null }, orgs,
    unread: convs.reduce((n, c) => n + c.unread, 0), mentions: convs.reduce((n, c) => n + c.mentions, 0), kudiUrl: kudiConfig()?.url ?? null, smsEnabled: smsEnabled(), filesEnabled: !!storageConfig(), aiEnabled: !!aiConfig() && PLANS[s.plan].ai && org.aiEnabled, recordingEnabled: recordingReady(org), operator,
  };
});
/** La reprise d'une transcription se fait après la réponse. */
export const maxDuration = 300;
export const PATCH = authed(async ({ s, read }) => {
  const b = await read(z.object({ name: Name("votre nom").optional(), title: z.string().trim().max(80).optional(), presence: z.enum(["AUTO", "BUSY", "DND"]).optional(), locale: z.enum(["fr", "en"]).optional(), avatar: z.string().refine((v) => !!readAvatar(v)).nullable().optional() }));
  if (b.name || b.locale || b.avatar !== undefined) await db().user.update({ where: { id: s.userId }, data: { displayName: b.name, locale: b.locale, avatar: b.avatar } });
  if (b.locale) await rememberLang(b.locale);
  await withTenant(s.tenantId, (tx) => tx.membership.update({ where: { id: s.membershipId }, data: { title: b.title, presence: b.presence } }));
});

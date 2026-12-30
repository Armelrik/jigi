import "server-only";
import type { MeDto } from "@/lib/types";
import { withUser } from "./db";
import { kudiConfig } from "./env";
import type { AppSession } from "./session";
import { smsEnabled } from "./sms";
import { storageConfig } from "./storage";
/** Premier état de l'interface, précisé ensuite par /me. */
export async function shellMe(s: AppSession): Promise<MeDto> {
  const orgs = await withUser(s.userId, (tx) => tx.organization.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }));
  return { user: { id: s.userId, name: s.name, email: s.email, emailVerified: s.emailVerified, phone: s.phone, phoneVerified: s.phoneVerified, locale: s.locale, photo: null, avatar: null }, membershipId: s.membershipId, role: s.role, title: s.title, presence: s.presence, org: { id: s.tenantId, name: s.tenantName, plan: s.plan, timezone: s.timezone, kudi: s.kudiLinked, logo: null }, orgs, unread: 0, mentions: 0, kudiUrl: kudiConfig()?.url ?? null, smsEnabled: smsEnabled(), filesEnabled: !!storageConfig(), recordingEnabled: false, operator: false, aiEnabled: false };
}

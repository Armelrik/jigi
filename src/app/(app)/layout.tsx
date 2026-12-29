import { smsEnabled } from "@/server/sms";
import { Shell } from "@/components/shell/shell";
import { withUser } from "@/server/db";
import { kudiConfig } from "@/server/env";
import { storageConfig } from "@/server/storage";
import { requirePageSession } from "@/server/session";
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const s = await requirePageSession();
  const orgs = await withUser(s.userId, (tx) => tx.organization.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }));
  return <Shell me={{ user: { id: s.userId, name: s.name, email: s.email, emailVerified: s.emailVerified, phone: s.phone, phoneVerified: s.phoneVerified, locale: s.locale, photo: null, avatar: null }, membershipId: s.membershipId, role: s.role, title: s.title, presence: s.presence, org: { id: s.tenantId, name: s.tenantName, plan: s.plan, timezone: s.timezone, kudi: s.kudiLinked, logo: null }, orgs, unread: 0, mentions: 0, kudiUrl: kudiConfig()?.url ?? null, smsEnabled: smsEnabled(), filesEnabled: !!storageConfig(), recordingEnabled: false, operator: false, aiEnabled: false /* précisé par /me */ }}>{children}</Shell>;
}

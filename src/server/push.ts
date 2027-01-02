import "server-only";
import { after } from "next/server";
import { generateRequestDetails } from "web-push";
import { allowedPushEndpoint, messagePush, wantsPush, type PushPayload } from "@/domain/notify";
import { fcmConfig, isPhone, phoneData, sendFcm, type PhoneMode } from "./fcm";
import { db, withTenant } from "./db";
import { appUrl } from "./env";
import { translator } from "./i18n";

type Translator = ReturnType<typeof translator>;

/** Notifications push des navigateurs (norme Web Push, chiffrées jusqu'à l'appareil). Sans clés VAPID, rien n'est proposé ni envoyé. */
export function pushConfig() {
  const publicKey = process.env.VAPID_PUBLIC_KEY, privateKey = process.env.VAPID_PRIVATE_KEY;
  return publicKey && privateKey ? { publicKey, privateKey, subject: appUrl().startsWith("https:") ? appUrl() : "https://jigi.invalid" } : null;
}
export const endpointAllowed = (endpoint: string) => allowedPushEndpoint(endpoint, process.env.PUSH_TEST_ORIGIN || undefined);

const DAY = 86_400_000;
/** Au moins un moyen d'envoi : navigateurs, ou application Android. */
export const pushEnabled = () => !!(pushConfig() || fcmConfig());
export interface Send {
  userId: string; payload: (tr: Translator) => PushPayload; ttl: number; urgent: boolean;
  /** Application Android : sonnerie d'un appel, puis son arrêt. `only` : rien pour les navigateurs. */
  phone?: { mode: PhoneMode; tag: string; only?: boolean };
}

export async function sendPush(sends: Send[], only?: { endpoint: string }): Promise<number> {
  const c = pushConfig();
  if (!pushEnabled() || !sends.length) return 0;
  // Un appareil qui n'a pas ouvert Jigi depuis 30 jours ne reçoit plus rien.
  const subs = await db().pushSubscription.findMany({ where: { userId: { in: sends.map((s) => s.userId) }, seenAt: { gte: new Date(Date.now() - 30 * DAY) }, ...only }, include: { user: { select: { locale: true } } } });
  const jobs = subs.flatMap((sub) => sends.filter((s) => s.userId === sub.userId).map((s) => ({ sub, s })));
  let delivered = 0;
  const gone: string[] = [];
  for (let i = 0; i < jobs.length; i += 50) await Promise.all(jobs.slice(i, i + 50).map(async ({ sub, s }) => {
    try {
      if (isPhone(sub.endpoint)) {
        const mode = s.phone?.mode ?? "alert", p = mode === "stop" ? null : s.payload(translator(sub.user.locale)), sent = await sendFcm(sub.endpoint, phoneData(mode, s.phone?.tag ?? p!.tag, p), s.ttl, s.urgent);
        if (sent === "ok") delivered++; else if (sent === "gone") gone.push(sub.id);
        return;
      }
      if (!c || s.phone?.only || !endpointAllowed(sub.endpoint)) return;
      const d = generateRequestDetails({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, JSON.stringify(s.payload(translator(sub.user.locale))), { vapidDetails: c, TTL: s.ttl, urgency: s.urgent ? "high" : "normal" });
      const r = await fetch(d.endpoint, { method: "POST", headers: d.headers as Record<string, string>, body: new Uint8Array(d.body), redirect: "error", signal: AbortSignal.timeout(5000) });
      if (r.ok) delivered++;
      else if (r.status === 404 || r.status === 410) gone.push(sub.id);
      else console.error(JSON.stringify({ at: "push", status: r.status }));
    } catch (e) { console.error(JSON.stringify({ at: "push", error: (e as Error).name, message: (e as Error).message.slice(0, 120) })); }
  }));
  if (gone.length) await db().pushSubscription.deleteMany({ where: { id: { in: gone } } });
  return delivered;
}

const later = (fn: () => Promise<unknown>) => { if (pushEnabled()) after(async () => { try { await fn(); } catch (e) { console.error(JSON.stringify({ at: "push", error: (e as Error).name })); } }); };
export const link = (tenantId: string, to: string) => `/ouvrir?espace=${tenantId}&vers=${encodeURIComponent(to)}`;

export const callTag = (meetingId: string) => `appel:${meetingId}`;

/** Après la réponse : tout est relu en base, donc un envoi annulé, supprimé ou déjà lu n'alerte personne. */
export function pushMessage(tenantId: string, messageId: string) {
  later(async () => {
    const sends = await withTenant(tenantId, async (tx): Promise<Send[]> => {
      const m = await tx.message.findUnique({ where: { id: messageId }, include: { sender: { include: { user: true } }, mentions: true, report: true, conversation: true, files: { orderBy: { position: "asc" }, take: 1 } } });
      if (!m || m.deletedAt) return [];
      const members = await tx.conversationMember.findMany({ where: { conversationId: m.conversationId, membershipId: { not: m.senderId }, lastReadSeq: { lt: m.seq }, membership: { status: "ACTIVE" } }, include: { membership: true } });
      const dm = m.conversation.kind !== "CHANNEL", group = m.conversation.kind === "GROUP", call = m.kind === "CALL", rings = call && dm && !!m.meetingId, code = call && m.meetingId ? (await tx.meeting.findUnique({ where: { id: m.meetingId }, select: { code: true } }))?.code : null;
      return members.flatMap(({ membership: p }) => {
        const mentioned = m.mentions.some((x) => x.membershipId === p.id), label = m.kind === "ANNOUNCE" ? "Annonce à confirmer" : m.report?.problem ? "Problème signalé sur un site" : undefined;
        if (!wantsPush({ level: p.notify, presence: p.presence }, { kind: call ? "CALL" : "MESSAGE", dm, mentioned: mentioned || !!label })) return [];
        // Seul un appel privé ou de groupe fait sonner ; dans un canal, il s'annonce comme un message.
        return [{ userId: p.userId, ttl: call ? 60 : DAY / 1000, urgent: call || dm || mentioned || !!label, phone: rings ? { mode: "ring", tag: callTag(m.meetingId!) } : undefined, payload: ({ t }) => ({ ...messagePush({ sender: m.sender.user.displayName + (group ? ` · ${m.conversation.name ?? t("Groupe")}` : ""), channel: dm ? null : m.conversation.name, body: m.body || (m.files[0] ? `${t("Fichier")} : ${m.files[0].name}` : ""), mentioned, label, call, preview: p.notifyPreview }, t), url: link(tenantId, code ? `/r/${code}` : `/messages/${m.conversationId}`), tag: m.conversationId }) }];
      });
    });
    await sendPush(sends);
  });
}

/** Appel pris sur un appareil : les autres téléphones de cette personne cessent de sonner. */
export function stopRinging(userId: string, meetingId: string) {
  later(() => sendPush([{ userId, ttl: 60, urgent: true, phone: { mode: "stop", tag: callTag(meetingId), only: true }, payload: () => ({ title: "", body: "", url: "/", tag: "" }) }]));
}
/** Fin d'un appel : la sonnerie s'arrête partout, et devient « Appel manqué » pour qui n'est pas venu. */
export function pushCallOver(tenantId: string, meetingId: string) {
  later(async () => {
    const sends = await withTenant(tenantId, async (tx): Promise<Send[]> => {
      const m = await tx.meeting.findUnique({ where: { id: meetingId }, include: { attendees: { where: { state: "ADMITTED" } }, invites: { include: { membership: true } } } });
      const conv = m?.conversationId ? await tx.conversation.findUnique({ where: { id: m.conversationId } }) : null;
      if (!m || !conv || m.kind !== "CALL" || conv.kind === "CHANNEL") return [];
      const host = await tx.membership.findUnique({ where: { id: m.hostId }, include: { user: true } }), group = conv.kind === "GROUP", name = conv.name;
      return m.invites.flatMap(({ membership: p }): Send[] => {
        if (p.status !== "ACTIVE" || !wantsPush({ level: p.notify, presence: p.presence }, { kind: "CALL" })) return [];
        const came = m.attendees.some((a) => a.membershipId === p.id);
        return [{ userId: p.userId, ttl: came ? 60 : DAY / 1000, urgent: true, phone: { mode: came ? "stop" : "missed", tag: callTag(meetingId), only: true }, payload: ({ t }) => ({ title: (host?.user.displayName ?? "Jigi") + (group ? ` · ${name ?? t("Groupe")}` : ""), body: t("Appel manqué"), url: link(tenantId, `/messages/${conv.id}`), tag: conv.id }) }];
      });
    });
    await sendPush(sends);
  });
}

export function pushMeeting(tenantId: string, meetingId: string, what: "invite" | "update" | "cancel") {
  later(async () => {
    const sends = await withTenant(tenantId, async (tx): Promise<Send[]> => {
      const m = await tx.meeting.findUnique({ where: { id: meetingId }, include: { invites: { include: { membership: true } } } });
      if (!m) return [];
      const host = await tx.membership.findUnique({ where: { id: m.hostId }, include: { user: true } }), now = m.kind === "INSTANT";
      const when = (locale: string) => new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short", timeZone: m.timezone }).format(m.startAt);
      const news = what === "cancel" ? "réunion annulée" : what === "update" ? "réunion modifiée" : now ? "vous attend en réunion" : "invitation";
      return m.invites.filter((i) => i.membership.status === "ACTIVE" && wantsPush({ level: i.membership.notify, presence: i.membership.presence }, { kind: "MEETING" }))
        .map((i) => ({ userId: i.membership.userId, ttl: now ? 300 : DAY / 1000, urgent: now, payload: ({ t, locale }) => ({ title: `${host?.user.displayName ?? "Jigi"} · ${t(news)}`, body: i.membership.notifyPreview ? `${m.title}${now ? "" : ` · ${when(locale)}`}` : now ? t("Rejoindre la réunion") : when(locale), url: link(tenantId, now ? `/r/${m.code}` : "/reunions"), tag: m.id }) }));
    });
    await sendPush(sends);
  });
}

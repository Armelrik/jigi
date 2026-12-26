import "server-only";
import { after } from "next/server";
import { withTenant } from "./db";
import { emailEnabled, sendEmail } from "./email";
import { appUrl } from "./env";
import { translator } from "./i18n";
import { link } from "./push";

const MIN = 60_000, last = new Map<string, number>();
interface Missed { membershipId: string; email: string; locale: string; conversationId: string; direct: boolean; channel: string | null; senders: string[]; count: number; top: number }

/**
 * Mention ou message privé non lu depuis 30 min : un seul e-mail par personne, au plus toutes les 2 h, sans le texte des
 * messages. Déclenché, comme les rappels, par l'activité d'un membre ; au-delà de 3 jours, le message n'est plus signalé.
 */
export function mailMissedLater(tenantId: string) {
  if (!emailEnabled() || Date.now() - (last.get(tenantId) ?? 0) < MIN) return;
  if (last.size > 5000) last.clear();
  last.set(tenantId, Date.now());
  after(async () => { try { await mailMissed(tenantId); } catch (e) { console.error(JSON.stringify({ at: "missed", error: (e as Error).name })); } });
}

async function mailMissed(tenantId: string) {
  const { org, rows } = await withTenant(tenantId, async (tx) => {
    const none = { org: "", rows: [] as Missed[] };
    // Un seul serveur à la fois ; les marques sont posées avant l'envoi, pour ne jamais écrire deux fois.
    const [lock] = await tx.$queryRaw<{ ok: boolean }[]>`SELECT pg_try_advisory_xact_lock(hashtext(${`missed:${tenantId}`})) AS ok`;
    if (!lock?.ok) return none;
    const rows = await tx.$queryRaw<Missed[]>`
      SELECT p.id AS "membershipId", u.email, u.locale, c.id AS "conversationId", c.kind = 'DM' AS direct, c.name AS channel,
        array_agg(DISTINCT su.display_name) AS senders, count(*)::int AS count, max(m.seq)::int AS top
      FROM conversation_members cm
      JOIN memberships p ON p.id = cm.membership_id AND p.status = 'ACTIVE' AND p.notify_email AND p.notify <> 'NONE' AND p.presence <> 'DND'
        AND (p.mailed_at IS NULL OR p.mailed_at < now() - interval '2 hours') AND (p.last_seen_at IS NULL OR p.last_seen_at < now() - interval '10 minutes')
      JOIN users u ON u.id = p.user_id AND u.email_verified_at IS NOT NULL
      JOIN conversations c ON c.id = cm.conversation_id
      JOIN messages m ON m.conversation_id = c.id AND m.seq > greatest(cm.last_read_seq, cm.mailed_seq) AND m.sender_id <> p.id AND m.deleted_at IS NULL
        AND m.created_at BETWEEN now() - interval '3 days' AND now() - interval '30 minutes'
      JOIN memberships sp ON sp.id = m.sender_id JOIN users su ON su.id = sp.user_id
      WHERE c.kind = 'DM' OR EXISTS (SELECT 1 FROM mentions x WHERE x.message_id = m.id AND x.membership_id = p.id)
      GROUP BY p.id, u.email, u.locale, c.id ORDER BY max(m.created_at) DESC`;
    if (!rows.length) return none;
    for (const r of rows) await tx.conversationMember.update({ where: { conversationId_membershipId: { conversationId: r.conversationId, membershipId: r.membershipId } }, data: { mailedSeq: r.top } });
    await tx.membership.updateMany({ where: { id: { in: rows.map((r) => r.membershipId) } }, data: { mailedAt: new Date() } });
    return { org: (await tx.organization.findUniqueOrThrow({ where: { id: tenantId }, select: { name: true } })).name, rows };
  });
  const people = Map.groupBy(rows, (r) => r.membershipId);
  for (const list of people.values()) {
    const { t } = translator(list[0]!.locale), n = list.reduce((a, r) => a + r.count, 0), who = (r: Missed) => r.senders.slice(0, 3).join(", ") + (r.senders.length > 3 ? "…" : "");
    const lines = list.slice(0, 8).map((r) => `• ${r.direct ? t`${who(r)} vous a écrit` : t`${who(r)} vous a mentionné dans #${r.channel}`}${r.count > 1 ? ` (${r.count})` : ""}`);
    await sendEmail({
      to: list[0]!.email, subject: n > 1 ? t`${n} messages vous attendent sur Jigi` : t("Un message vous attend sur Jigi"),
      intro: [`${org}`, ...lines, ...(list.length > 8 ? ["…"] : [])].join("\n"), button: t("Ouvrir Jigi"),
      url: appUrl() + link(tenantId, list.length > 1 ? "/messages" : `/messages/${list[0]!.conversationId}`), note: t("Pour ne plus recevoir ces e-mails : Jigi, Paramètres, Notifications."),
    });
  }
}

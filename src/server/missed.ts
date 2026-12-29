import "server-only";
import { after } from "next/server";
import { withTenant, type Tx } from "./db";
import { cancelEmail, deliver, emailEnabled } from "./email";
import { appUrl } from "./env";
import { translator } from "./i18n";
import { link } from "./push";

const MIN = 60_000, last = new Map<string, number>();
interface Missed { membershipId: string; email: string; locale: string; conversationId: string; direct: boolean; grp: boolean; announce: boolean; channel: string | null; senders: string[]; count: number; top: number }

const quiet = (at: string, fn: () => Promise<unknown>) => after(async () => { try { await fn(); } catch (e) { console.error(JSON.stringify({ at, error: (e as Error).name })); } });
const lock = async (tx: Tx, tenantId: string, wait: boolean) => { const key = `missed:${tenantId}`; if (wait) { await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${key}))`; return true; } return (await tx.$queryRaw<{ ok: boolean }[]>`SELECT pg_try_advisory_xact_lock(hashtext(${key})) AS ok`)[0]!.ok; };
/** Mentions, annonces et messages privés non lus à signaler : pour un message précis, ou tous ceux de plus de 30 min. */
function find(tx: Tx, messageId: string | null) {
  return tx.$queryRaw<Missed[]>`
    SELECT p.id AS "membershipId", u.email, u.locale, c.id AS "conversationId", c.kind <> 'CHANNEL' AS direct, c.kind = 'GROUP' AS grp, bool_or(m.kind = 'ANNOUNCE') AS announce, c.name AS channel,
      array_agg(DISTINCT su.display_name) AS senders, count(*)::int AS count, max(m.seq)::int AS top
    FROM conversation_members cm
    JOIN memberships p ON p.id = cm.membership_id AND p.status = 'ACTIVE' AND p.notify_email AND p.notify <> 'NONE' AND p.presence <> 'DND'
      AND (p.mailed_at IS NULL OR p.mailed_at < now() - interval '2 hours') AND (p.last_seen_at IS NULL OR p.last_seen_at < now() - make_interval(mins => ${messageId ? 2 : 10}::int))
    JOIN users u ON u.id = p.user_id AND u.email_verified_at IS NOT NULL
    JOIN conversations c ON c.id = cm.conversation_id
    JOIN messages m ON m.conversation_id = c.id AND m.seq > greatest(cm.last_read_seq, cm.mailed_seq) AND m.sender_id <> p.id AND m.deleted_at IS NULL
      AND m.created_at BETWEEN now() - interval '3 days' AND now() - make_interval(mins => ${messageId ? 0 : 30}::int) AND (${messageId}::uuid IS NULL OR m.id = ${messageId}::uuid)
    JOIN memberships sp ON sp.id = m.sender_id JOIN users su ON su.id = sp.user_id
    WHERE c.kind <> 'CHANNEL' OR m.kind = 'ANNOUNCE' OR EXISTS (SELECT 1 FROM mentions x WHERE x.message_id = m.id AND x.membership_id = p.id)
    GROUP BY p.id, u.email, u.locale, c.id ORDER BY max(m.created_at) DESC`;
}
const claim = async (tx: Tx, tenantId: string, rows: Missed[], at: Date) => {
  for (const r of rows) await tx.conversationMember.update({ where: { conversationId_membershipId: { conversationId: r.conversationId, membershipId: r.membershipId } }, data: { mailedSeq: r.top } });
  await tx.membership.updateMany({ where: { id: { in: rows.map((r) => r.membershipId) } }, data: { mailedAt: at, mailId: null } });
  return { org: (await tx.organization.findUniqueOrThrow({ where: { id: tenantId }, select: { name: true } })).name, rows };
};
function compose(tenantId: string, org: string, list: Missed[]) {
  const { t } = translator(list[0]!.locale), n = list.reduce((a, r) => a + r.count, 0), who = (r: Missed) => r.senders.slice(0, 3).join(", ") + (r.senders.length > 3 ? "…" : "");
  const lines = list.slice(0, 8).map((r) => `• ${r.grp ? (r.channel ? t`${who(r)} : message dans le groupe ${r.channel}` : t`${who(r)} : message dans un groupe`) : r.direct ? t`${who(r)} vous a écrit` : r.announce ? t`${who(r)} : annonce dans #${r.channel}` : t`${who(r)} vous a mentionné dans #${r.channel}`}${r.count > 1 ? ` (${r.count})` : ""}`);
  return {
    to: list[0]!.email, subject: n > 1 ? t`${n} messages vous attendent sur Jigi` : t("Un message vous attend sur Jigi"),
    intro: [org, ...lines, ...(list.length > 8 ? ["…"] : [])].join("\n"), button: t("Ouvrir Jigi"),
    url: appUrl() + link(tenantId, list.length > 1 ? "/messages" : `/messages/${list[0]!.conversationId}`), note: t("Pour ne plus recevoir ces e-mails : Jigi, Paramètres, Notifications."),
  };
}

/**
 * Mention ou message privé pour une personne absente : l'e-mail est programmé chez Brevo pour dans 30 min, sans le texte du
 * message, puis annulé si elle lit avant. Au plus un toutes les 2 h ; le reste est rattrapé par `mailMissedLater`.
 */
export function scheduleMissed(tenantId: string, messageId: string) {
  if (!emailEnabled()) return;
  quiet("missed-plan", async () => {
    const at = new Date(Date.now() + 30 * MIN);
    const { org, rows } = await withTenant(tenantId, async (tx) => { await lock(tx, tenantId, true); return claim(tx, tenantId, await find(tx, messageId), at); });
    await Promise.all(rows.map(async (r) => {
      const id = await deliver(compose(tenantId, org, [r]), at), where = { conversationId_membershipId: { conversationId: r.conversationId, membershipId: r.membershipId } };
      const late = await withTenant(tenantId, async (tx) => {
        // Échec : les marques sont retirées, le rattrapage prendra le relais.
        if (!id) { await tx.conversationMember.update({ where, data: { mailedSeq: r.top - 1 } }); await tx.membership.updateMany({ where: { id: r.membershipId, mailedAt: at }, data: { mailedAt: null } }); return false; }
        const [m, p] = [await tx.conversationMember.findUnique({ where }), await tx.membership.findUnique({ where: { id: r.membershipId } })];
        if (!m || !p || p.status !== "ACTIVE" || !p.notifyEmail || p.notify === "NONE" || m.lastReadSeq >= r.top) { await tx.membership.updateMany({ where: { id: r.membershipId, mailedAt: at }, data: { mailedAt: null } }); return true; }
        await tx.membership.update({ where: { id: r.membershipId }, data: { mailId: id } }); return false;
      });
      if (late && id) await cancelEmail(id); // lu ou refusé pendant la programmation
    }));
  });
}
/** Annule l'e-mail encore programmé pour cette personne : elle a lu, ne veut plus d'e-mails, ou n'est plus membre. */
export async function cancelMissed(tenantId: string, membershipId: string) {
  if (!emailEnabled()) return;
  const id = await withTenant(tenantId, async (tx) => {
    const m = await tx.membership.findFirst({ where: { id: membershipId, mailId: { not: null }, mailedAt: { gt: new Date() } }, select: { mailId: true } });
    return m && (await tx.membership.updateMany({ where: { id: membershipId, mailId: m.mailId }, data: { mailId: null, mailedAt: null } })).count ? m.mailId : null;
  });
  if (id) await cancelEmail(id);
}
export const cancelMissedLater = (tenantId: string, membershipId: string) => { if (emailEnabled()) quiet("missed-cancel", () => cancelMissed(tenantId, membershipId)); };

/** Message supprimé : l'e-mail programmé qui l'annonçait n'a plus lieu d'être. */
export function cancelMissedMessage(tenantId: string, conversationId: string, seq: number) {
  if (emailEnabled()) quiet("missed-cancel", async () => { for (const m of await withTenant(tenantId, (tx) => tx.conversationMember.findMany({ where: { conversationId, mailedSeq: seq, lastReadSeq: { lt: seq } }, select: { membershipId: true } }))) await cancelMissed(tenantId, m.membershipId); });
}

/** Rattrapage, déclenché par l'activité d'un membre : un e-mail groupé par personne ; au-delà de 3 jours, plus rien. */
export function mailMissedLater(tenantId: string) {
  if (!emailEnabled() || Date.now() - (last.get(tenantId) ?? 0) < MIN) return;
  if (last.size > 5000) last.clear();
  last.set(tenantId, Date.now());
  quiet("missed", async () => {
    // Un seul serveur à la fois ; les marques sont posées avant l'envoi, pour ne jamais écrire deux fois.
    const r = await withTenant(tenantId, async (tx) => { if (!(await lock(tx, tenantId, false))) return null; const rows = await find(tx, null); return rows.length ? claim(tx, tenantId, rows, new Date()) : null; });
    if (r) for (const list of Map.groupBy(r.rows, (x) => x.membershipId).values()) await deliver(compose(tenantId, r.org, list));
  });
}

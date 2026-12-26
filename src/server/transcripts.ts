import "server-only";
import { MINUTES_SCHEMA, batch, emptyMinutes, mergeMinutes, minutesInput, minutesPrompt, paragraphs, readMinutes, type Minutes, type Segment } from "@/domain/minutes";
import { PLANS } from "@/domain/plans";
import type { Prisma } from "@/generated/prisma/client";
import { AiBusy, aiConfig, askJson, transcribe } from "./ai";
import { db, withTenant } from "./db";
import { translator } from "./i18n";
import { readRange } from "./storage";

/** Dix minutes de son à 64 kbit/s : sous la taille acceptée par le fournisseur, et une reprise ne refait que ce morceau. */
const CHUNK = (64_000 / 8) * 600, BUDGET = 200_000, LEASE = 5 * 60_000, TRIES = 4, PROMPT_VERSION = 1;
const json = (x: unknown) => x as Prisma.InputJsonValue;

/**
 * Transcrit puis résume, morceau par morceau. Chaque étape est sauvegardée : une panne, une limite de débit ou la fin du temps
 * accordé par l'hébergeur reprend au même endroit. Vrai si la transcription vient de se terminer pendant cet appel.
 */
export async function advance(tenantId: string, id: string): Promise<boolean> {
  const start = Date.now(); let told = false;
  while (Date.now() - start < BUDGET) {
    // Un seul serveur à la fois sur un enregistrement.
    const r = await withTenant(tenantId, async (tx) => {
      const now = new Date(), { count } = await tx.recording.updateMany({ where: { id, state: "READY", AND: [{ OR: [{ textState: "RUNNING" }, { minutesState: "RUNNING" }] }, { OR: [{ leaseUntil: null }, { leaseUntil: { lt: now } }] }] }, data: { leaseUntil: new Date(now.getTime() + LEASE), attempts: { increment: 1 } } });
      if (!count) return null;
      const r = await tx.recording.findUniqueOrThrow({ where: { id }, include: { meeting: true } }), org = await tx.organization.findUniqueOrThrow({ where: { id: tenantId } });
      return { ...r, host: await tx.membership.findUnique({ where: { id: r.meeting.hostId } }), allowed: org.aiEnabled && PLANS[org.plan].ai && !!aiConfig() };
    });
    if (!r) return told;
    const texting = r.textState === "RUNNING", save = (data: Prisma.RecordingUpdateManyMutationInput) => withTenant(tenantId, (tx) => tx.recording.updateMany({ where: { id, state: "READY" }, data: { attempts: 0, leaseUntil: null, ...data } }));
    const fail = () => save(texting ? { textState: "FAILED" } : { minutesState: "FAILED" });
    // L'accord de l'espace a été retiré entre-temps : plus rien ne part.
    if (!r.allowed || r.attempts > TRIES) { await fail(); return told; }
    const list = r.segments as unknown as Segment[];
    try {
      if (texting) {
        const total = Number(r.audioSize), from = Number(r.nextByte), to = Math.min(total, from + CHUNK), part = paragraphs(await transcribe(await readRange(`${tenantId}/rec-${id}.mp3`, from, to)), Math.round((from / total) * (r.durationMs ?? 0)));
        const all = [...list, ...part], done = to >= total;
        const { count } = await save({ segments: json(all), nextByte: to, ...(done ? { textState: "DONE", minutesState: all.length ? "RUNNING" : "NONE", minutes: json(emptyMinutes()), nextLine: 0 } : {}) });
        if (done && count && all.length) told = true;
      } else {
        const n = batch(list, r.nextLine), part = list.slice(r.nextLine, r.nextLine + n), user = r.host && (await db().user.findUnique({ where: { id: r.host.userId }, select: { locale: true } }));
        const a = await askJson({ system: minutesPrompt(translator(user?.locale ?? "fr").lang), user: minutesInput(part), name: "minutes", schema: MINUTES_SCHEMA, maxTokens: 2500, busy: true }), out = readMinutes(a.json, part);
        if (!out) throw new Error("Réponse inutilisable");
        await withTenant(tenantId, (tx) => tx.aiJob.create({ data: { tenantId, kind: "meeting_minutes", sourceId: id, model: aiConfig()!.model, promptVersion: PROMPT_VERSION, requestedBy: r.startedBy, state: "DONE", tokensIn: a.tokensIn, tokensOut: a.tokensOut } }));
        const next = r.nextLine + n;
        await save({ minutes: json(mergeMinutes((r.minutes as unknown as Minutes | null) ?? emptyMinutes(), out)), nextLine: next, ...(next >= list.length ? { minutesState: "DRAFT" } : {}) });
      }
    } catch (e) {
      const busy = e instanceof AiBusy ? e.seconds * 1000 : 0;
      console.error(JSON.stringify({ at: "transcript", id, error: (e as Error).message.slice(0, 80), wait: busy }));
      // Débit limité : ce n'est pas un échec, on attend le délai demandé.
      await save({ attempts: busy ? 0 : r.attempts, leaseUntil: new Date(Date.now() + (busy || 5000)) });
      if (busy > 65_000 || Date.now() - start + busy > BUDGET) return told;
      await new Promise((ok) => setTimeout(ok, (busy || 5000) + 250));
    }
  }
  return told;
}

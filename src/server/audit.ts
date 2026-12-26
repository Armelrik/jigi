import type { Tx } from "./db";
/** Trace une action sensible ; jamais de contenu de message. Table en ajout seul pour l'application. */
export const audit = (tx: Tx, e: { tenantId: string; actorId: string | null; action: string; target?: string | null; result?: string; detail?: Record<string, string | number | boolean | null> }) =>
  tx.auditLog.createMany({ data: [{ tenantId: e.tenantId, actorId: e.actorId, action: e.action, target: e.target ?? null, result: e.result ?? "ok", detail: e.detail }] });

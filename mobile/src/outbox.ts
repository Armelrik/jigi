import { File, Paths } from "expo-file-system";
import type { FileDto } from "../../src/lib/types";

/** Messages écrits hors connexion : gardés dans le stockage privé de l'application, renvoyés avec le même identifiant. */
export interface Draft { clientId: string; conversationId: string; body: string; at: string; files?: FileDto[]; announce?: boolean; error?: string }
const file = () => new File(Paths.document, "envois.json");
let cache: Draft[] | null = null;
export function outbox(): Draft[] { if (!cache) try { const f = file(); cache = f.exists ? (JSON.parse(f.textSync()) as Draft[]) : []; } catch { cache = []; } return cache; }
export function saveOutbox(d: Draft[]) { cache = d; try { const f = file(); if (!f.exists) f.create(); f.write(JSON.stringify(d.slice(-200))); } catch { /* stockage plein : la file reste en mémoire */ } }
export function clearOutbox() { cache = []; try { const f = file(); if (f.exists) f.delete(); } catch { /* rien à effacer */ } }

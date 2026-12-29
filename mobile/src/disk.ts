import { Directory, File, Paths } from "expo-file-system";
/** Petits fichiers du stockage privé de l'application, hors des sauvegardes d'Android (voir allowBackup). */
const dir = () => new Directory(Paths.document, "lecture");
export function readFile(name: string): string | null { try { const f = new File(dir(), name); return f.exists ? f.textSync() : null; } catch { return null; } }
export function writeFile(name: string, text: string) { try { const d = dir(); if (!d.exists) d.create({ intermediates: true }); const f = new File(d, name); if (!f.exists) f.create(); f.write(text); } catch { /* stockage plein : la lecture hors connexion attendra */ } }
export function removeFile(name: string) { try { const f = new File(dir(), name); if (f.exists) f.delete(); } catch { /* rien à effacer */ } }
export function names(): string[] { try { return dir().list().map((x) => x.name); } catch { return []; } }
export function wipeFiles() { try { const d = dir(); if (d.exists) d.delete(); } catch { for (const n of names()) removeFile(n); } }

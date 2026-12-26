/** Taille maximale d'un fichier : au-delà, l'envoi en une fois est trop fragile sur un réseau lent. */
export const FILE_MAX = 50 * 1024 * 1024;
export const FILES_PER_MESSAGE = 10;
/** Programmes et scripts : refusés, car un clic suffit à les lancer. */
const BLOCKED = /\.(exe|msi|msix|bat|cmd|com|scr|pif|ps1|vbs|vbe|js|jse|wsf|wsh|hta|jar|apk|app|dmg|pkg|lnk|reg|cpl|dll|sh|url|iso|img)$/i;
export const isBlocked = (name: string) => BLOCKED.test(name);

/** Nom affichable : sans chemin, caractère de contrôle ni inversion de sens (« facture[RLO]fdp.exe »). */
export function cleanName(raw: string): string {
  const n = raw.normalize("NFC").replace(/^.*[\\/]/, "").replace(/[\p{Cc}\p{Cf}\u2028\u2029]/gu, "").replace(/\s+/g, " ").trim().replace(/[. ]+$/, "");
  if (n.length <= 150) return n || "fichier";
  const ext = /\.[^.]{1,10}$/.exec(n)?.[0] ?? "";
  return n.slice(0, 150 - ext.length) + ext;
}
/** Seules ces images s'affichent dans la conversation ; tout le reste se télécharge (SVG et HTML compris). */
export const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"];
export const isImage = (mime: string) => IMAGE_TYPES.includes(mime);
/** Messages vocaux et sons : écoutés dans la conversation. */
export const isAudio = (mime: string) => /^audio\/(webm|mp4|x-m4a|mpeg|ogg|wav|aac)$/.test(mime);
export const cleanMime = (m: string) => (/^[\w.+-]+\/[\w.+-]+$/.test(m) ? m.toLowerCase() : "application/octet-stream");
export const disposition = (name: string) => `attachment; filename="${name.replace(/[^\x20-\x7e]|["\\%]/g, "_")}"; filename*=UTF-8''${encodeURIComponent(name).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)}`;
export function fileSize(n: number, lang: "fr" | "en" = "fr"): string {
  const en = lang === "en";
  if (n < 1024) return `${n} ${en ? "B" : "o"}`;
  const [v, u] = n < 1024 ** 2 ? [n / 1024, "Ko"] : n < 1024 ** 3 ? [n / 1024 ** 2, "Mo"] : [n / 1024 ** 3, "Go"];
  return `${v.toLocaleString(en ? "en-GB" : "fr-FR", { maximumFractionDigits: v < 10 ? 1 : 0 })} ${en ? u.replace("o", "B") : u}`;
}

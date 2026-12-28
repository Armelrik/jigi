/**
 * Audience des pages publiques : une page vue devient un compteur agrégé, sans donnée personnelle.
 * Ni adresse IP, ni cookie, ni identifiant : la page, la provenance, le pays (déduit par l'hébergeur),
 * le type d'appareil (largeur d'écran) et la langue. Les robots sont écartés.
 */
export type Device = "mobile" | "tablette" | "ordinateur";
export interface RawView { path?: unknown; referrer?: unknown; utm?: unknown; width?: unknown; lang?: unknown; first?: unknown }
export interface AudienceView { path: string; source: string; device: Device; lang: "fr" | "en"; visit: boolean }

/** Seules pages comptées : celles qu'un visiteur voit sans compte. */
export const PUBLIC_PAGES = ["/presentation", "/offre", "/inscription"] as const;
export const PAGE_LABEL: Record<string, string> = { "/presentation": "Présentation", "/offre": "Demande d'offre", "/inscription": "Inscription", "/telecharger/android": "Téléchargement Android" };
/** Pages comptées, y compris le lien de téléchargement (compté par le serveur). */
export const COUNTED_PAGES = [...PUBLIC_PAGES, "/telecharger/android"] as const;

const BOT = /bot|crawl|spider|slurp|preview|headless|lighthouse|facebookexternalhit|embedly|whatsapp\/|curl|wget|python|node-fetch|axios/i;
const OWN = /^jigi\.erpkudi\.com$|^localhost$|\.vercel\.app$/;
const KNOWN: [RegExp, string][] = [
  [/(^|\.)erpkudi\.com$/, "Kudi (erpkudi.com)"],
  [/(^|\.)google\./, "Google"], [/(^|\.)bing\.com$/, "Bing"], [/(^|\.)duckduckgo\.com$/, "DuckDuckGo"], [/(^|\.)yahoo\./, "Yahoo"],
  [/(^|\.)linkedin\.com$|^lnkd\.in$/, "LinkedIn"], [/(^|\.)facebook\.com$|^fb\.me$/, "Facebook"], [/(^|\.)instagram\.com$/, "Instagram"],
  [/(^|\.)whatsapp\.com$|^wa\.me$/, "WhatsApp"], [/(^|\.)t\.co$|(^|\.)x\.com$|(^|\.)twitter\.com$/, "X (Twitter)"], [/(^|\.)youtube\.com$|^youtu\.be$/, "YouTube"],
  [/(^|\.)chatgpt\.com$|(^|\.)openai\.com$|(^|\.)perplexity\.ai$|(^|\.)claude\.ai$/, "Assistant IA"],
];

export const isBot = (ua: string | null | undefined) => !ua || BOT.test(ua);
export const countryOf = (h: string | null | undefined) => (h && /^[A-Z]{2}$/.test(h) ? h : "--");

export function sourceOf(referrer: string, utm: string): string {
  const u = utm.trim().toLowerCase().replace(/[^a-z0-9._-]/g, "").slice(0, 40);
  if (u) return `campagne:${u}`;
  let host = "";
  try { host = new URL(referrer).hostname.toLowerCase().replace(/^www\./, ""); } catch { return "Direct"; }
  if (!host || OWN.test(host)) return "Direct";
  return KNOWN.find(([re]) => re.test(host))?.[1] ?? host.slice(0, 60);
}

export function normalizeView(raw: RawView): AudienceView | null {
  if (typeof raw.path !== "string") return null;
  const path = (raw.path.split(/[?#]/)[0] ?? "").toLowerCase().replace(/\/+$/, "") || "/";
  if (!(PUBLIC_PAGES as readonly string[]).includes(path)) return null;
  const w = typeof raw.width === "number" && Number.isFinite(raw.width) ? raw.width : 1280;
  return {
    path,
    source: sourceOf(typeof raw.referrer === "string" ? raw.referrer : "", typeof raw.utm === "string" ? raw.utm : ""),
    device: w < 768 ? "mobile" : w < 1100 ? "tablette" : "ordinateur",
    lang: raw.lang === "en" ? "en" : "fr",
    visit: raw.first === true,
  };
}

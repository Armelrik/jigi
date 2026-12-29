/** Pays proposés : code ISO, nom, indicatif, longueurs du numéro sans indicatif, zéro de tête à retirer ou non, fuseaux. */
interface Country { iso: string; name: string; dial: string; len: number[]; zero?: boolean; zones: string[] }
export const COUNTRIES: Country[] = [
  { iso: "BF", name: "Burkina Faso", dial: "226", len: [8], zones: ["Africa/Ouagadougou"] }, { iso: "BJ", name: "Bénin", dial: "229", len: [10], zones: ["Africa/Porto-Novo"] },
  { iso: "CI", name: "Côte d'Ivoire", dial: "225", len: [10], zones: ["Africa/Abidjan"] }, { iso: "GH", name: "Ghana", dial: "233", len: [9], zero: true, zones: ["Africa/Accra"] },
  { iso: "GN", name: "Guinée", dial: "224", len: [9], zones: ["Africa/Conakry"] }, { iso: "ML", name: "Mali", dial: "223", len: [8], zones: ["Africa/Bamako"] },
  { iso: "MR", name: "Mauritanie", dial: "222", len: [8], zones: ["Africa/Nouakchott"] }, { iso: "NE", name: "Niger", dial: "227", len: [8], zones: ["Africa/Niamey"] },
  { iso: "NG", name: "Nigeria", dial: "234", len: [10], zero: true, zones: ["Africa/Lagos"] }, { iso: "SN", name: "Sénégal", dial: "221", len: [9], zones: ["Africa/Dakar"] },
  { iso: "TG", name: "Togo", dial: "228", len: [8], zones: ["Africa/Lome"] }, { iso: "CM", name: "Cameroun", dial: "237", len: [9], zones: ["Africa/Douala"] },
  { iso: "BE", name: "Belgique", dial: "32", len: [9], zero: true, zones: ["Europe/Brussels"] }, { iso: "CA", name: "Canada", dial: "1", len: [10], zones: ["America/Toronto", "America/Montreal"] },
  { iso: "FR", name: "France", dial: "33", len: [9], zero: true, zones: ["Europe/Paris"] },
];
const country = (iso: string) => COUNTRIES.find((c) => c.iso === iso);
/** Pays probable d'après le fuseau de l'appareil ; le Burkina Faso sinon. */
export const guessCountry = (zone: string) => COUNTRIES.find((c) => c.zones.includes(zone))?.iso ?? "BF";
/** Une saisie qui ressemble à un numéro, dès deux chiffres. */
export const looksLikePhone = (v: string) => /^\s*\+?[\d\s().-]{2,}$/.test(v) && /\d.*\d/.test(v);

/** Forme internationale unique, « +22670123456 », ou null si le numéro n'est pas plausible. `iso` sert aux numéros sans indicatif. */
export function normalizePhone(raw: string, iso?: string): string | null {
  let v = raw.trim();
  if (!/^\+?[\d\s().-]+$/.test(v)) return null;
  v = v.replace(/\(0\)/, "").replace(/[\s().-]/g, "").replace(/^00/, "+");
  let c = iso ? country(iso) : undefined;
  if (v.startsWith("+")) {
    c = COUNTRIES.find((x) => v.startsWith(`+${x.dial}`));
    if (!c) return /^\+[1-9]\d{7,14}$/.test(v) ? v : null;
    v = v.slice(c.dial.length + 1);
  } else if (!c) return null;
  // Indicatif saisi sans « + » : 226 70 12 34 56.
  else if (v.startsWith(c.dial) && c.len.includes(v.length - c.dial.length)) v = v.slice(c.dial.length);
  if (c.zero) v = v.replace(/^0/, "");
  // Bénin : les anciens numéros à 8 chiffres ont reçu le préfixe 01 fin 2024.
  if (c.iso === "BJ" && v.length === 8) v = `01${v}`;
  return c.len.includes(v.length) ? `+${c.dial}${v}` : null;
}
export function formatPhone(p: string): string {
  const c = COUNTRIES.find((x) => p.startsWith(`+${x.dial}`)); if (!c) return p;
  const n = p.slice(c.dial.length + 1);
  return `+${c.dial} ${(n.length === 9 ? [n.slice(0, 2), n.slice(2, 5), n.slice(5, 7), n.slice(7)] : n.match(/.{1,2}/g)!).join(" ")}`;
}
/** Identifiant tel qu'il part au serveur : un numéro devient international, le reste est envoyé tel quel. */
export const toLogin = (v: string, iso: string) => (looksLikePhone(v) ? normalizePhone(v, iso) ?? v.trim() : v.trim());

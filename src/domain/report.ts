export interface Position { latitude: number; longitude: number; accuracy: number | null }
const round = (n: number) => Math.round(n * 1e5) / 1e5;
/** Un mètre suffit : au-delà, les décimales ne sont que du bruit. */
export const tidy = (p: Position): Position => ({ latitude: round(p.latitude), longitude: round(p.longitude), accuracy: p.accuracy === null ? null : Math.min(100_000, Math.max(0, Math.round(p.accuracy))) });
export const mapUrl = (p: Pick<Position, "latitude" | "longitude">) => `https://www.openstreetmap.org/?mlat=${p.latitude}&mlon=${p.longitude}#map=17/${p.latitude}/${p.longitude}`;
const WEEK = 7 * 86_400_000;
/** Heure de prise donnée par l'appareil, pour un rapport resté sans réseau : ni dans le futur, ni vieille de plus de sept jours. */
export const takenAt = (given: Date | undefined, now = new Date()) => (given && given <= now && now.getTime() - given.getTime() <= WEEK ? given : now);
/** Bornes d'une journée ou des derniers jours, dans le fuseau de l'appareil. */
export function period(value: string, now = new Date()): { from?: Date; to?: Date } {
  const start = (d: Date, n = 0) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) { const [y, m, d] = value.split("-").map(Number); const x = new Date(y!, m! - 1, d!); return { from: x, to: start(x, 1) }; }
  return /^\d{1,3}$/.test(value) ? { from: start(now, 1 - Number(value)) } : {};
}

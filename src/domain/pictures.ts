export const PICTURE_MAX_BYTES = 150 * 1024, PICTURE_MAX_SIDE = 512;
/** Lit le vrai format et les dimensions dans les octets : ni le nom ni le type annoncés ne comptent. PNG et JPEG seulement. */
export function readImage(b: Uint8Array): { mime: "image/png" | "image/jpeg"; width: number; height: number } | null {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (b.length > 33 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((x, i) => b[i] === x) && v.getUint32(12) === 0x49484452) return { mime: "image/png", width: v.getUint32(16), height: v.getUint32(20) };
  if (b[0] !== 0xff || b[1] !== 0xd8) return null;
  for (let i = 2; i + 9 < b.length && b[i] === 0xff;) {
    const m = b[i + 1]!;
    if (m === 0xff) { i++; continue; }
    if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return { mime: "image/jpeg", height: v.getUint16(i + 5), width: v.getUint16(i + 7) };
    i += 2 + v.getUint16(i + 2);
  }
  return null;
}

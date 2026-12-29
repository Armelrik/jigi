/** Personnage affiché quand la caméra est coupée : cinq chiffres, un par choix. Aucune image à envoyer. */
export const PARTS = { skin: 6, hair: 10, face: 6, outfit: 5, color: 8 } as const;
export type Part = keyof typeof PARTS;
export type AvatarLook = Record<Part, number>;
const KEYS = Object.keys(PARTS) as Part[];
export const writeAvatar = (a: AvatarLook) => KEYS.map((k) => a[k]).join("");
/** Le code vient d'un autre participant : tout ce qui sort des choix prévus est ignoré. */
export function readAvatar(code: unknown): AvatarLook | null {
  if (typeof code !== "string" || !/^\d{5}$/.test(code)) return null;
  const look = Object.fromEntries(KEYS.map((k, i) => [k, Number(code[i])])) as AvatarLook;
  return KEYS.every((k) => look[k] < PARTS[k]) ? look : null;
}
export const randomAvatar = (rnd: () => number = Math.random) => writeAvatar(Object.fromEntries(KEYS.map((k) => [k, Math.floor(rnd() * PARTS[k])])) as AvatarLook);

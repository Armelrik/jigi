/** Volet : Jigi en version étroite, affiché dans Kudi. Seules ses pages sont des destinations permises, avec un texte limité. */
export function voletPath(raw: string | null | undefined): string | null {
  if (!raw || raw.length > 1_500 || !/^\/volet(\/(reunions|partager|messages\/[0-9a-f-]{36}))?(\?|$)/.test(raw)) return null;
  const u = new URL(raw, "https://jigi.invalid"), q = new URLSearchParams();
  for (const k of ["texte", "titre"]) { const v = u.searchParams.get(k); if (v) q.set(k, v.slice(0, 600)); }
  return u.pathname + (q.size ? `?${q}` : "");
}

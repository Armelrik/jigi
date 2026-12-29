export const MENTION = /@\[([^\]\n]{1,80})\]\(([0-9a-f-]{36})\)/g;

/** Membres mentionnés dans un message (« @[Nom](identifiant) »), sans doublon. */
export function mentionedIds(body: string): string[] {
  return [...new Set([...body.matchAll(MENTION)].map((m) => m[2]!))];
}

export type Part = { type: "text" | "mention" | "link"; value: string };
/** Découpe un message en texte, mentions et liens ; l'affichage reste en texte échappé par React. */
export function messageParts(body: string): Part[] {
  const out: Part[] = [];
  const re = new RegExp(`${MENTION.source}|(https?:\\/\\/[^\\s<>"']+)`, "g");
  let at = 0;
  for (const m of body.matchAll(re)) {
    if (m.index > at) out.push({ type: "text", value: body.slice(at, m.index) });
    out.push(m[3] ? { type: "link", value: m[3] } : { type: "mention", value: m[1]! });
    at = m.index + m[0].length;
  }
  if (at < body.length) out.push({ type: "text", value: body.slice(at) });
  return out;
}

export const plainText = (body: string) => body.replace(MENTION, "@$1");

export function channelSlug(name: string): string {
  return name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
}

export function initials(name: string): string {
  const w = name.replace(/\([^)]*\)/g, " ").split(/[^\p{L}\p{N}\p{M}'’]+/u).filter(Boolean);
  return ((w[0]?.[0] ?? "?") + (w.length > 1 ? w[w.length - 1]![0] : "")).toUpperCase();
}

/** Nom affiché d'un groupe : le sien, ou ses premiers membres. */
export const groupTitle = (name: string | null, others: string[], fallback: string) => name || (others.length ? others.slice(0, 3).join(", ") + (others.length > 3 ? ` +${others.length - 3}` : "") : fallback);

const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/\r?\n/g, "\\n").replace(/([,;])/g, "\\$1");
const stamp = (d: Date) => d.toISOString().replace(/[-:]|\.\d{3}/g, "");
/** Lignes de 75 octets au plus (RFC 5545). */
function fold(line: string): string {
  const out: string[] = [];
  let cur = "", size = 0;
  for (const ch of line) {
    const n = Buffer.byteLength(ch);
    if (size + n > (out.length ? 74 : 75)) { out.push(cur); cur = ""; size = 0; }
    cur += ch; size += n;
  }
  return [...out, cur].join("\r\n ");
}

/** Entrée d'agenda : heure en UTC, donc le même instant à Ouagadougou et à Paris. */
export function meetingIcs(m: { id: string; title: string; description: string | null; startAt: Date; durationMin: number; url: string; canceled: boolean }, now = new Date()): string {
  return [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Jigi//Reunions//FR", `METHOD:${m.canceled ? "CANCEL" : "PUBLISH"}`, "BEGIN:VEVENT",
    `UID:${m.id}@jigi`, `DTSTAMP:${stamp(now)}`, `DTSTART:${stamp(m.startAt)}`, `DTEND:${stamp(new Date(m.startAt.getTime() + m.durationMin * 60_000))}`,
    `SUMMARY:${esc(m.title)}`, `DESCRIPTION:${esc([m.description, `Rejoindre : ${m.url}`].filter(Boolean).join("\n"))}`, `URL:${m.url}`,
    ...(m.canceled ? ["STATUS:CANCELLED"] : []), "END:VEVENT", "END:VCALENDAR", "",
  ].map(fold).join("\r\n");
}

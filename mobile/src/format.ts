export const plain = (b: string) => b.replace(/@\[([^\]\n]{1,80})\]\([0-9a-f-]{36}\)/g, "@$1");
const day = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
export const time = (iso: string) => new Date(iso).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
export function dayLabel(iso: string) { const d = Math.round((day(new Date(iso)) - day(new Date())) / 86_400_000); return d === 0 ? "Aujourd'hui" : d === 1 ? "Demain" : d === -1 ? "Hier" : new Date(iso).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" }); }

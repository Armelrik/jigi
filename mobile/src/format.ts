import { locale, t } from "@/i18n";
export const plain = (b: string) => b.replace(/@\[([^\]\n]{1,80})\]\([0-9a-f-]{36}\)/g, "@$1");
const day = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
export const time = (iso: string) => new Date(iso).toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" });
export function dayLabel(iso: string) { const d = Math.round((day(new Date(iso)) - day(new Date())) / 86_400_000); return d === 0 ? t("Aujourd'hui") : d === 1 ? t("Demain") : d === -1 ? t("Hier") : new Date(iso).toLocaleDateString(locale(), { weekday: "long", day: "numeric", month: "long" }); }

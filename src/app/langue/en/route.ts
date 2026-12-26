import { EN } from "@/lib/i18n/en";
/** Dictionnaire anglais, chargé avant l'affichage par les seules pages en anglais. L'adresse change à chaque version. */
export const dynamic = "force-static";
export const GET = () => new Response(`self.JIGI_EN=${JSON.stringify(EN)}`, { headers: { "Content-Type": "text/javascript; charset=utf-8", "Cache-Control": "public, max-age=31536000, immutable" } });

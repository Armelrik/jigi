"use client";
import { Field } from "@/components/ui";
import { CAPS } from "@/domain/data-saver";
import { t } from "@/lib/i18n";
import { setSaver, useSaver } from "@/lib/saver";

export const mo = (n: number) => (n < 10 ? n.toFixed(1).replace(".", t(",")) : String(Math.round(n)));
export function DataSettings({ className, heading }: { className: string; heading: string }) {
  const { prefs, on, used } = useSaver(), row = "flex items-start gap-3 text-sm", box = "mt-0.5 h-4 w-4";
  return (
    <section className={className} id="donnees"><h2 className={heading}>{t("Données mobiles")}</h2>
      <p className="text-sm">{t("Vos réunions ce mois-ci, sur cet appareil :")}{" "}<b className="tabular-nums">{t("environ")}{" "}{mo(used)}{" "}{t("Mo")}</b></p>
      <label className={row}><input type="checkbox" className={box} checked={on} onChange={(e) => setSaver({ on: e.target.checked })} /><span><b className="font-semibold">{t("Économiseur de données")}</b><span className="block text-xs text-ink-muted">{t("Les images s'affichent au toucher et les réunions s'ouvrent en Jigi Lite.")}</span></span></label>
      <label className={row}><input type="checkbox" className={box} checked={prefs.light} onChange={(e) => setSaver({ light: e.target.checked })} /><span><b className="font-semibold">{t("Alléger les photos avant l'envoi")}</b><span className="block text-xs text-ink-muted">{t("Une photo de téléphone passe souvent sous 500 Ko. Vous pouvez choisir l'original à chaque envoi.")}</span></span></label>
      <Field label={t("Plafond par réunion")} hint={t("La vidéo se réduit à l'approche du plafond, puis s'arrête. La voix et l'écran partagé continuent.")}><select className="field" value={prefs.cap} onChange={(e) => setSaver({ cap: Number(e.target.value) })}>{CAPS.map((c) => <option key={c} value={c}>{c ? `${c} ${t("Mo")}` : t("Aucun")}</option>)}</select></Field>
      <p className="text-xs text-ink-muted">{t("Ces réglages valent pour cet appareil seulement.")}</p>
    </section>
  );
}

"use client";
import { HardHat, MapPin, TriangleAlert } from "lucide-react";
import { mapUrl } from "@/domain/report";
import { dayLabel, time } from "@/lib/format";
import type { ReportInfoDto } from "@/lib/types";
import { t } from "@/lib/i18n";
/** Site, problème éventuel, heure de prise et position d'un rapport de terrain. */
export function ReportInfo({ r, sentAt }: { r: ReportInfoDto; sentAt?: string }) {
  const late = sentAt && Date.parse(sentAt) - Date.parse(r.at) > 10 * 60_000;
  return (
    <div className="mb-1.5 flex flex-wrap items-center gap-2 text-xs" onClick={(e) => e.stopPropagation()}>
      <span className="flex items-center gap-1.5 rounded-full bg-tint px-2.5 py-1 font-semibold text-link"><HardHat className="h-3.5 w-3.5" />{r.site}</span>
      {r.problem && <span className="flex items-center gap-1.5 rounded-full bg-red-500/10 px-2.5 py-1 font-semibold text-red-700 dark:text-red-300"><TriangleAlert className="h-3.5 w-3.5" />{t("Problème")}</span>}
      {r.position && <a href={mapUrl(r.position)} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 font-medium text-link hover:underline"><MapPin className="h-3.5 w-3.5" />{t("Voir sur la carte")}{r.position.accuracy !== null && <span className="font-normal text-ink-muted">{t`(à ${r.position.accuracy} m près)`}</span>}</a>}
      {late && <span className="text-ink-muted">{t`Pris ${dayLabel(r.at).toLowerCase()} à ${time(r.at)}`}</span>}
    </div>
  );
}

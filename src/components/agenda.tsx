"use client";
import { CalendarDays, CalendarPlus, ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";
import useSWR from "swr";
import { Empty, ErrorNote } from "@/components/ui";
import { MeetingCard, ScheduleDialog } from "@/components/meetings";
import { WEEKDAYS } from "@/domain/daily";
import { addDays, addMonths, dayKey, monthGrid, weekGrid } from "@/domain/calendar";
import { get, message } from "@/lib/api";
import { cn } from "@/lib/cn";
import { dayLabel, time } from "@/lib/format";
import type { MeetingDto } from "@/lib/types";
import { locale, t } from "@/lib/i18n";

export function AgendaScreen() {
  const [day, setDay] = useState(() => new Date()), [view, setView] = useState<"month" | "week">("month"), [plan, setPlan] = useState(false);
  const days = view === "month" ? monthGrid(day) : weekGrid(day), from = days[0]!, to = addDays(days.at(-1)!, 1);
  const { data, error, mutate } = useSWR<MeetingDto[]>(`/calendar?de=${from.toISOString()}&a=${to.toISOString()}`, get, { refreshInterval: 30_000, keepPreviousData: true });
  const byDay = new Map<string, MeetingDto[]>(); for (const m of data ?? []) { const k = dayKey(new Date(m.startAt)); byDay.set(k, [...(byDay.get(k) ?? []), m]); }
  const list = byDay.get(dayKey(day)) ?? [], today = dayKey(new Date());
  const move = (n: number) => setDay(view === "month" ? addMonths(day, n) : addDays(day, 7 * n));
  const title = view === "month" ? day.toLocaleDateString(locale(), { month: "long", year: "numeric" }) : `${from.toLocaleDateString(locale(), { day: "numeric", month: "short" })} – ${days.at(-1)!.toLocaleDateString(locale(), { day: "numeric", month: "short", year: "numeric" })}`;
  return (
    <div className="mx-auto max-w-6xl space-y-5 p-4 md:p-8">
      <div className="flex flex-wrap items-center gap-2"><h1 className="mr-auto font-display text-2xl font-bold">{t("Agenda")}</h1>
        <div className="flex rounded-lg border border-line p-0.5 text-sm font-medium" role="group" aria-label={t("Affichage")}>{(["month", "week"] as const).map((v) => <button key={v} aria-pressed={view === v} onClick={() => setView(v)} className={cn("rounded-md px-3 py-1.5", view === v ? "bg-tint text-link" : "text-ink-muted")}>{v === "month" ? t("Mois") : t("Semaine")}</button>)}</div>
        <button className="btn-primary" onClick={() => setPlan(true)}><CalendarPlus className="h-4 w-4" />{t("Planifier")}</button></div>
      <div className="flex items-center gap-1"><button className="icon-btn" onClick={() => move(-1)} aria-label={t("Période précédente")}><ChevronLeft className="h-5 w-5" /></button><button className="icon-btn" onClick={() => move(1)} aria-label={t("Période suivante")}><ChevronRight className="h-5 w-5" /></button><h2 className="font-semibold first-letter:uppercase" aria-live="polite">{title}</h2><button className="btn-soft ml-auto px-3 py-1.5" onClick={() => setDay(new Date())}>{t("Aujourd'hui")}</button></div>
      <ErrorNote>{error && message(error)}</ErrorNote>
      <div className="grid items-start gap-6 xl:grid-cols-[1fr_340px]">
        <div className="card overflow-hidden"><div className="grid grid-cols-7 border-b border-line bg-surface-muted text-center text-xs font-medium text-ink-muted">{WEEKDAYS.map((d) => <span key={d} className="py-2">{t(d)}</span>)}</div>
          <div className="grid grid-cols-7 gap-px bg-line">{days.map((d) => {
            const k = dayKey(d), items = byDay.get(k) ?? [], max = view === "month" ? 3 : 12, on = k === dayKey(day);
            return (
              <button key={k} data-day={k} onClick={() => setDay(d)} aria-pressed={on} aria-label={t`${d.toLocaleDateString(locale(), { weekday: "long", day: "numeric", month: "long" })}, ${items.length} réunion${items.length > 1 ? "s" : ""}`}
                className={cn("flex min-w-0 flex-col items-stretch gap-1 bg-surface p-1 text-left align-top hover:bg-surface-muted md:p-1.5", view === "month" ? "min-h-14 md:min-h-24" : "min-h-14 md:min-h-80", on && "relative z-10 ring-2 ring-inset ring-brand-500")}>
                <span className={cn("grid h-7 w-7 place-items-center self-center rounded-full text-sm md:self-start", k === today ? "bg-brand-500 font-semibold text-white" : view === "month" && d.getMonth() !== day.getMonth() && "text-ink-muted")}>{d.getDate()}</span>
                {items.length > 0 && <span className="mx-auto h-1.5 w-1.5 rounded-full bg-brand-500 md:hidden" />}
                {items.slice(0, max).map((m) => <span key={m.id} className={cn("hidden truncate rounded px-1.5 py-0.5 text-xs md:block", m.state === "ENDED" ? "bg-surface-muted text-ink-muted" : m.myResponse === "DECLINED" ? "border border-line text-ink-muted line-through" : "bg-tint text-link")}><b className="font-semibold">{time(m.startAt)}</b> {m.title}</span>)}
                {items.length > max && <span className="hidden px-1.5 text-xs text-ink-muted md:block">+ {items.length - max}</span>}
              </button>);
          })}</div></div>
        <section aria-label={t("Réunions du jour choisi")}><h2 className="mb-3 font-display text-lg font-bold first-letter:uppercase">{dayLabel(day.toISOString())}</h2>
          <div className="space-y-3">{list.map((m) => <MeetingCard key={m.id} m={m} full onChange={() => void mutate()} />)}{data && !list.length && <div className="card"><Empty icon={CalendarDays} title={t("Rien de prévu ce jour")} /></div>}</div></section>
      </div>
      {plan && <ScheduleDialog day={day} onClose={() => setPlan(false)} onDone={() => void mutate()} />}
    </div>
  );
}

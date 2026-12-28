"use client";

import Link from "next/link";
import { allReleases, scheduleHref, type ScheduleFilters } from "@/lib/schedule-month";
import { formats, type Platform } from "@/lib/studio";

export function ScheduleControls({ view, date, platforms, filters, change, disabled }: {
  view: "month" | "week"; date: string; platforms: Platform[]; filters: ScheduleFilters;
  change: (filters: ScheduleFilters) => void; disabled?: boolean;
}) {
  return <div className="schedule-controls">
    {view === "month" && <nav aria-label="Вид графика">
      {(["week", "month"] as const).map((key) => <Link key={key} aria-current={key === view ? "page" : undefined}
        href={scheduleHref(key, date, filters)}>{key === "week" ? "Неделя" : "Месяц"}</Link>)}
    </nav>}
    <select aria-label="Площадка" disabled={disabled} value={filters.platform}
      onChange={(event) => change({ ...filters, platform: event.target.value })}>
      <option value="">Все площадки</option>
      {platforms.map(({ key, label }) => <option key={key} value={key}>{label}</option>)}
    </select>
    <select aria-label="Формат" disabled={disabled} value={filters.format}
      onChange={(event) => change({ ...filters, format: event.target.value })}>
      <option value="">Все форматы</option>
      {Object.entries(formats).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
    </select>
    {(filters.platform || filters.format) && <button type="button" disabled={disabled} onClick={() => change(allReleases)}
      className="section-link">Сбросить</button>}
  </div>;
}

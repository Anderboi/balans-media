"use client";

import { ArrowLeft, ArrowRight, ArrowUpRight, Check, Pin } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { displayDate, type PublicationEntry } from "@/lib/publications";
import { publicationLabel } from "@/lib/publication-methods";
import { monthDays, scheduleHref, type MonthRange, type ScheduleFilters } from "@/lib/schedule-month";
import { slotTargetFor, type ScheduleSlot } from "@/lib/schedule-template";
import { releaseCountLabel } from "@/lib/schedule-grouping";
import type { Platform } from "@/lib/studio";
import { ScheduleControls } from "./schedule-controls";
import { ScheduleCover } from "./schedule-cover";

export function ScheduleMonth({ range, today, templates, entries, platforms, initialFilters, failed }: {
  range: MonthRange; today: string; templates: ScheduleSlot[][]; entries: PublicationEntry[];
  platforms: Platform[]; initialFilters: ScheduleFilters; failed: boolean;
}) {
  const [filters, setFilters] = useState(initialFilters);
  const [date, setDate] = useState(range.selected);
  const days = monthDays(range, templates, entries, filters);
  const selected = days.find((day) => day.date === date) ?? days[0];
  const releases = days.flatMap((day) => day.releases);
  const free = days.reduce((sum, day) => sum + (day.date >= today ? day.free : 0), 0);
  const unfilled = days.reduce((sum, day) => sum + (day.date < today ? day.free : 0), 0);
  const start = new Date(range.start + "T00:00:00Z").getUTCDay();
  const weekLink = scheduleHref("week", selected.date, filters);
  const label = (key: string) => platforms.find((platform) => platform.key === key)?.label ?? key;
  const dayLabel = (value: string) => displayDate(value, { day: "numeric", month: "long", weekday: "long" });

  return <section aria-labelledby="calendar-month">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 id="calendar-month" className="font-serif text-2xl first-letter:uppercase">
        {displayDate(range.start, { month: "long", year: "numeric" })}
      </h2>
      <nav className="flex gap-2" aria-label="Месяцы графика">
        <Link className="week-control bg-card" aria-label="Предыдущий месяц" href={scheduleHref("month", range.previous, filters)}><ArrowLeft size={17} /></Link>
        <Link className="week-control bg-card" href={scheduleHref("month", today, filters)}>Этот месяц</Link>
        <Link className="week-control bg-card" aria-label="Следующий месяц" href={scheduleHref("month", range.next, filters)}><ArrowRight size={17} /></Link>
      </nav>
    </div>
    <ScheduleControls view="month" date={selected.date} platforms={platforms} filters={filters} change={setFilters} />
    {failed ? <p role="alert" className="form-error">Не удалось загрузить месяц. Обновите страницу.</p> : <>
      <div className="month-totals" role="status">
        <span>Назначено <b>{releases.filter((entry) => entry.status === "scheduled").length}</b></span>
        <span>Опубликовано <b>{releases.filter((entry) => entry.status === "published").length}</b></span>
        <span>Свободных мест <b>{free}</b></span>
        {unfilled > 0 && <span>Не заполнено в прошлом <b>{unfilled}</b></span>}
      </div>
      {!releases.length && !days.some((day) => day.targets.length) && <p className="muted my-3 text-sm">В этом месяце нет подходящих слотов и выпусков.</p>}
      <div className="month-layout">
        <div>
          <div className="month-grid" role="group" aria-label="Дни месяца">
            {["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"].map((name) => <span key={name} aria-hidden>{name}</span>)}
            {days.map((day, index) => {
              const groups = [...new Map(day.releases.map((entry) => [entry.item_id, entry])).values()];
              const count = day.releases.length;
              const past = day.date < today;
              const warning = day.blocked > 0 || day.free > 0;
              return <button type="button" key={day.date} className="month-day" data-past={past || undefined} aria-pressed={selected.date === day.date}
                aria-current={day.date === today ? "date" : undefined} style={index === 0 ? { gridColumnStart: (start + 6) % 7 + 1 } : undefined}
                aria-label={dayLabel(day.date) + ", " + releaseCountLabel(count) + (past ? ", не заполнено " : ", свободно ") + day.free + ", конфликтов " + day.blocked}
                onClick={() => setDate(day.date)}>
                <span className="month-number">{index + 1}</span>
                <span className="month-materials">
                  {groups.slice(0, 2).map((entry) => <span key={entry.id}>
                    <ScheduleCover entry={entry} className="size-6" /><span className="truncate">{entry.material.title}</span>
                  </span>)}
                  {groups.length > 2 && <span>Ещё {groups.length - 2}</span>}
                </span>
                <span className="month-count" data-warning={warning || undefined}>
                  {count > 0 && <span>{count}<span className="month-long"> вып.</span></span>}
                  {day.blocked > 0 ? <span>!</span> : day.free ? <span>{past ? "−" : "+"}{day.free}</span> : count > 0 && <Check size={12} />}
                </span>
              </button>;
            })}
          </div>
          <p className="muted mt-3 text-xs">Число — выпуски, «+» — свободно, «−» — не заполнено в прошлом, «!» — конфликт.</p>
        </div>
        <section className="month-detail" aria-label="Выбранный день">
          <h3 className="text-lg font-medium first-letter:uppercase" aria-live="polite">{dayLabel(selected.date)}</h3>
          <Link className="section-link" href={weekLink + "#schedule-day-" + selected.date}>Открыть неделю <ArrowUpRight size={15} /></Link>
          {selected.releases.map((entry) => <Link className="month-row" key={entry.id} href={`/studio/${entry.item_id}?platform=${entry.platform_key}#variant-${entry.platform_key}`}>
            <ScheduleCover entry={entry} />
            <span className="min-w-0 break-words">
              <strong>{entry.material.title}</strong>
              <span>{entry.scheduled_time && entry.scheduled_time.slice(0, 5) + " · "}{publicationLabel(entry.platform_key, entry.publication_method, entry.platform.label)}</span>
              <span>{entry.is_pinned && <Pin size={12} className="mr-1 inline" aria-label="Закреплено" />}
                {entry.status === "published" ? "Опубликовано" : entry.scheduled_on! < today ? "Пропущено" : entry.platform_deferred ? "Отложено" : "В графике"}</span>
            </span>
          </Link>)}
          {selected.targets.map(({ slot, completion }) => {
            const names = (keys: string[]) => keys.map((key) => publicationLabel(key, slotTargetFor(slot, key)?.method, label(key))).join(", ");
            return (completion.freePlatforms.length > 0 || completion.blockedPlatforms.length > 0) &&
              <Link key={slot.id} className="month-row" href={weekLink + "#schedule-slot-" + slot.id}>
                <span className="min-w-0 break-words">
                  <strong>{slot.time} · {slot.title}</strong>
                  {completion.freePlatforms.length > 0 && <span>{selected.date < today ? "Не заполнено" : "Свободно"} · {names(completion.freePlatforms)}</span>}
                  {completion.blockedPlatforms.length > 0 && <span>Проверить формат · {names(completion.blockedPlatforms)}</span>}
                </span><ArrowUpRight className="ml-auto shrink-0" size={15} />
              </Link>;
          })}
          {!selected.releases.length && !selected.targets.length && <p className="muted text-sm">Нет слотов и выпусков по выбранным условиям.</p>}
        </section>
      </div>
    </>}
  </section>;
}

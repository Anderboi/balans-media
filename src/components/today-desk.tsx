"use client";

import { ArrowUpRight, CalendarDays, Check, ChevronRight, Clock3, Layers, Pin } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { PublicationControl } from "./studio/publication-control";
import { zoneLabel } from "@/lib/workspace-settings";
import { PublicationList } from "./publication-views";
import { publicationLabel } from "@/lib/publication-methods";
import { displayDate, type PublicationEntry } from "@/lib/publications";
import { releaseCountLabel } from "@/lib/schedule-grouping";
import { formats, type StudioItemSummary } from "@/lib/studio";
import type { TodayData } from "@/lib/today";

const day = (date: string) => displayDate(date, { day: "numeric", month: "short" });
const platform = (entry: PublicationEntry) => publicationLabel(entry.platform_key, entry.publication_method, entry.platform.label);
const reasons = { empty: "Нужен материал", reserve: "Есть в резерве", draft: "Доработать", blocked: "Проверить формат" };

function Heading({ title, href, action }: { title: string; href: string; action: string }) {
  return <div className="section-heading"><h2>{title}</h2>
    <Link className="section-link" href={href}>{action}<ArrowUpRight aria-hidden size={15} /></Link>
  </div>;
}

function Stock({ data }: { data: TodayData }) {
  const { forecast, ready, reserve } = data;
  const covered = forecast?.covered;
  const [chosen, setChosen] = useState<number>();
  const active = chosen ?? (covered != null && forecast && covered < forecast.days.length ? covered : 0);
  const selected = forecast?.days[active];
  const firstAvailable = forecast?.needs.find(({ reason }) => reason === "reserve");
  const available = forecast?.needs.filter(({ reason }) => reason === "reserve").length ?? 0;
  return <section className="desk-stock">
    <div className="reserve-heading"><h2>Запас контента</h2><Layers size={19} aria-hidden /></div>
    {!forecast ? <p className="my-3 text-sm">Не удалось загрузить прогноз.</p>
      : covered == null ? <p className="my-3 text-sm">В ближайшие две недели нет слотов.</p> : <>
        <p className="reserve-number">{covered}<span> из {forecast.days.length} дней</span></p>
        <p className="text-sm">{covered === forecast.days.length ? "На две недели хватает материалов"
          : covered === 0 ? "На сегодня не всё готово" : "Первый пробел — " + day(forecast.days[covered].date)}</p>
        <div className="desk-bars" role="group" aria-label="Запас по дням">
          {forecast.days.map(({ date, slots, missing, available }, index) => <button key={date} type="button"
            onClick={() => setChosen(index)} aria-pressed={active === index}
            aria-label={day(date) + (slots ? `, не хватает выпусков ${missing}, из резерва ${available}` : ", без слотов")}
            data-state={!slots ? "off" : missing ? "gap" : available ? "reserve" : "ready"}>{Number(date.slice(-2))}</button>)}
        </div>
        <div className="flex justify-between muted text-xs"><span>{day(data.date)}</span><span>{day(forecast.days.at(-1)!.date)}</span></div>
        {selected && <div className="mt-3 text-sm" aria-live="polite">
          <Link href={`/schedule?week=${selected.date}`} className="font-medium hover:underline">{day(selected.date)} ↗</Link>
          {!selected.slots ? " · Без слотов" : !selected.missing && !selected.available ? " · Всё готово" :
            <span>{selected.missing > 0 && ` · Не готово ${selected.missing}`}{selected.available > 0 && ` · В резерве ${selected.available}`}</span>}
        </div>}
        <p className="muted mt-2 text-xs">Прогноз учитывает готовый резерв и дни без слотов. Выберите дату, чтобы увидеть детали.</p>
      </>}
    <div className="mt-4 border-t pt-3 text-sm">
      <Link href="/schedule#schedule-reserve" className="flex min-h-10 items-center justify-between gap-2">
        <span>В резерве · {reserve}</span><span className="flex items-center gap-1 font-medium">Готово · {ready}<ChevronRight size={15} aria-hidden /></span>
      </Link>
      {firstAvailable && <Link href={`/schedule?week=${firstAvailable.date}#schedule-slot-${firstAvailable.slot}`} className="text-accent-foreground hover:underline">Можно назначить {releaseCountLabel(available)} из резерва</Link>}
    </div>
  </section>;
}

function Needs({ forecast }: { forecast: NonNullable<TodayData["forecast"]> }) {
  if (!forecast.needs.length) return null;
  const rows = forecast.needs.map((need) => <li key={need.date + need.slot + need.platform}>
    <Link className="desk-need" href={`/schedule?week=${need.date}#schedule-slot-${need.slot}`}>
      <span className="desk-time">{day(need.date)}<small>{need.time}</small></span>
      <span className="min-w-0 break-words"><strong>{need.title}</strong>
        <span className="block muted text-sm">{need.label}{need.material && " · " + need.material}</span>
      </span>
      <span className={need.reason === "reserve" ? "text-success" : "text-warning"}>{reasons[need.reason]}</span>
    </Link>
  </li>);
  return <section className="work-section">
    <Heading title="Ближайшие задачи" href="/schedule" action="График" />
    <ul>{rows.slice(0, 4)}</ul>
    {rows.length > 4 && <details><summary className="desk-summary">Ещё {rows.length - 4} за две недели</summary>
      <ul>{rows.slice(4)}</ul></details>}
  </section>;
}

export function TodayDesk({ data, drafts, userId, children }: {
  data?: TodayData | null; drafts?: StudioItemSummary[] | null; userId?: string; children: ReactNode;
}) {
  const router = useRouter();
  const [notice, setNotice] = useState("");
  return <div className="desk">
    <div className="desk-main">
      <section className="desk-agenda">
        <div className="flex items-center justify-between gap-3">
          <h2>Опубликовать сегодня</h2>
          <Link href="/schedule" className="section-link">График <ArrowUpRight size={15} aria-hidden /></Link>
        </div>
        {data ? <>
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <span>Осталось · {data.today.length}</span>
            <Link href="/archive" className="flex items-center gap-1 text-success hover:underline"><Check size={15} aria-hidden />Опубликовано · {data.published.length}</Link>
          </div>
          <p className="text-success text-sm" role="status">{notice}</p>
          {data.today.length ? <ul className="mt-4">
            {data.today.map((entry) => <li className="desk-release" key={entry.id}>
              <span className="desk-time">{entry.scheduled_time?.slice(0, 5) ?? "—"}<small>{entry.scheduled_time ? zoneLabel(data.timeZone) : "Без времени"}</small></span>
              <div className="min-w-0">
                <Link className="break-words font-medium hover:underline" href={`/studio/${entry.item_id}?platform=${entry.platform_key}#variant-${entry.platform_key}`}>{entry.material.title}</Link>
                <p className="muted flex flex-wrap items-center gap-1 text-sm">{entry.is_pinned && <Pin size={13} aria-label="Закреплено" />}
                  {platform(entry)} · {formats[entry.material.format]}{entry.material.status === "draft" && <span className="text-warning"> · Черновик</span>}
                </p>
              </div>
              {userId && <PublicationControl publishOnly userId={userId} itemId={entry.item_id} entry={entry}
                platform={entry.platform_key} format={entry.material.format} today={data.date}
                onChange={() => { setNotice("Сохранено в архиве · " + platform(entry)); router.refresh(); }} />}
            </li>)}
          </ul> : <p className="muted mt-5 flex items-center gap-2 text-sm"><CalendarDays size={17} aria-hidden />
            {data.published.length ? "Больше нет назначений на сегодня." : "На сегодня пока нет назначений."}</p>}
        </> : <p className="muted text-sm">{data === null ? "Публикации не загрузились. Обновите страницу." : "Подключите рабочую область для планирования публикаций."}</p>}
      </section>
      {data && data.missedCount > 0 && <section className="desk-missed">
        <Link href="/schedule#schedule-missed" className="flex items-center gap-2 font-medium text-warning">
          <Clock3 size={17} aria-hidden />Пропущенные выпуски · {data.missedCount}<ChevronRight size={17} className="ml-auto" aria-hidden />
        </Link>
        {data.missed.map((entry) => <p key={entry.id} className="mt-2 break-words text-sm">
          {day(entry.scheduled_on!)} · {platform(entry)} · {entry.material.title}</p>)}
        <Link className="section-link" href="/schedule#schedule-missed">Перенести или подтвердить <ArrowUpRight size={15} aria-hidden /></Link>
      </section>}
      {data?.forecast && <Needs forecast={data.forecast} />}
      <section className="work-section">
        <Heading title="Черновики" href="/studio" action="Studio" />
        {drafts?.length ? <ul>{drafts.map((draft) => <li key={draft.id}>
          <Link className="flex min-h-12 items-center gap-3 border-b py-2 text-sm hover:underline" href={`/studio/${draft.id}`}>
            <span className="muted">{formats[draft.format]}</span><strong className="min-w-0 break-words font-medium">{draft.title}</strong>
            <ChevronRight size={16} className="ml-auto shrink-0" aria-hidden />
          </Link>
        </li>)}</ul> : <p className="muted text-sm">{drafts === null ? "Не удалось загрузить черновики." : "Незавершённых материалов пока нет."}</p>}
      </section>
      {children}
    </div>
    {data && <aside className="desk-side" aria-label="План публикаций">
      <Stock data={data} />
      <section className="work-section">
        <div className="section-heading"><h2>Дальше по графику</h2></div>
        {data.upcoming.length ? <PublicationList entries={data.upcoming} zone={zoneLabel(data.timeZone)} date /> : <p className="muted text-sm">Будущих назначений пока нет.</p>}
      </section>
    </aside>}
  </div>;
}

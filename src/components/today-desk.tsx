"use client";

import { ArrowUpRight, CalendarDays, Check, CheckCheck, ChevronDown, ChevronRight, Clock3, Layers, Pin, SquarePen } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition, type ReactNode } from "react";
import { Button, buttonVariants } from "./ui/button";
import { PlatformLabel } from "./ui/platform-label";
import { MarkPublishedDialog } from "./schedule/mark-published-dialog";
import { zoneLabel } from "@/lib/workspace-settings";
import { PublicationList } from "./publication-views";
import { publicationLabel } from "@/lib/publication-methods";
import { displayDate, type PublicationEntry } from "@/lib/publications";
import { scheduleSlotHref } from "@/lib/schedule-month";
import { materialCountLabel, platformCountLabel, releaseCountLabel } from "@/lib/schedule-grouping";
import { formats, type StudioItemSummary } from "@/lib/studio";
import { agendaGroups, todayAgenda, type TodayData } from "@/lib/today";
import { MaterialCover } from "./schedule/schedule-cover";
import { contentTypeIcons } from "./ui/content-type-icons";
import styles from "./today-desk.module.css";

const day = (date: string) => displayDate(date, { day: "numeric", month: "short" });
const reasons = { empty: "Нужен материал", reserve: "Есть в резерве", draft: "Доработать", blocked: "Проверить формат" };

function Heading({ title, href, action }: { title: string; href: string; action: string }) {
  return <div className={styles.heading}><h2>{title}</h2>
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
  const gap = forecast && covered != null ? forecast.days[covered] : undefined;
  const firstNeed = gap && forecast?.needs.find((need) => need.date === gap.date && need.reason !== "reserve");
  return <section className={styles.card}>
    <div className={styles.heading}><h2>Запас контента</h2><Layers size={19} aria-hidden /></div>
    {!forecast ? <p className={styles.empty}>Не удалось загрузить прогноз.</p>
      : covered == null ? <p className={styles.empty}>В ближайшие две недели нет слотов.</p> : <>
        <p className={styles.metric}>{!gap ? "Запас на 14 дней" : !covered ? "На сегодня не всё готово"
          : "Запас по " + displayDate(forecast.days[covered - 1].date, { day: "numeric", month: "long" })}</p>
        {firstNeed && <Link className="muted text-sm hover:underline" href={scheduleSlotHref(firstNeed.date, firstNeed.slot)}>
          {day(firstNeed.date)} · {firstNeed.title} · {reasons[firstNeed.reason].toLowerCase()}
        </Link>}
        <div className={styles.scale} aria-hidden>
          {forecast.days.map(({ date }, i) => <span key={date} data-state={i < covered ? "ready" : i === covered ? "gap" : undefined} />)}
        </div>
        <div className="flex justify-between muted text-xs"><span>{day(data.date)}</span>
          <span>{covered} из {forecast.days.length} дней</span><span>{day(forecast.days.at(-1)!.date)}</span></div>
      </>}
    {forecast && (covered != null || forecast.byFormat.length > 0) && <details className={styles.forecast}>
      <summary>Прогноз на 14 дней<ChevronDown size={18} aria-hidden /></summary>
      {covered != null && <>
        <div className={styles.days} role="group" aria-label="Запас по дням">
          {forecast.days.map(({ date, slots, missing, available }, index) => <button key={date} type="button"
            onClick={() => setChosen(index)} aria-pressed={active === index}
            aria-label={day(date) + (slots ? `, не хватает выпусков ${missing}, из резерва ${available}` : ", без слотов")}
            data-state={!slots ? "off" : missing ? "gap" : available ? "reserve" : "ready"}>
              <span>{displayDate(date, { weekday: "short" })}</span>{Number(date.slice(-2))}
            </button>)}
        </div>
        {selected && <div className="mt-3 text-sm" aria-live="polite">
          <Link href={`/schedule?week=${selected.date}`} className="font-medium hover:underline">{day(selected.date)} ↗</Link>
          {!selected.slots ? " · Без слотов" : !selected.missing && !selected.available ? " · Всё готово" :
            <span>{selected.missing > 0 && ` · Не готово ${selected.missing}`}{selected.available > 0 && ` · В резерве ${selected.available}`}</span>}
        </div>}
        <p className="muted mt-2 text-xs">Прогноз учитывает готовый резерв и дни без слотов. Выберите дату, чтобы увидеть детали.</p>
      </>}
      {forecast.byFormat.length > 0 && <div className="mt-4 border-t pt-3">
        <h3 className="text-sm font-medium">Готовые выпуски в резерве</h3>
        <ul className="mt-2 grid gap-2">
          {forecast.byFormat.map(({ format, ready, firstGap, planned }) => <li key={format} className="flex flex-wrap items-baseline justify-between gap-x-2 text-sm">
            <span>{formats[format]} · <strong className="font-medium tabular-nums">{ready}</strong></span>
            {firstGap ? <Link className="text-xs text-warning hover:underline"
              href={scheduleSlotHref(firstGap.date, firstGap.slot)}>
              {day(firstGap.date)} · {reasons[firstGap.reason]} ↗
            </Link> : <span className="muted text-xs">{planned ? "Хватает на 14 дней" : "Нет слотов"}</span>}
          </li>)}
        </ul>
      </div>}
    </details>}
    {firstAvailable && <Link href={scheduleSlotHref(firstAvailable.date, firstAvailable.slot)} className={styles.more}>
      Можно назначить {releaseCountLabel(available)} из резерва <ArrowUpRight size={16} aria-hidden />
    </Link>}
    {!forecast?.needs.length && <Reserve ready={ready} reserve={reserve} />}
  </section>;
}

function Reserve({ ready, reserve }: Pick<TodayData, "ready" | "reserve">) {
  return <Link href="/schedule#schedule-reserve" className={styles.more}>
    <Layers size={18} aria-hidden />Готово в резерве · {ready}{reserve !== ready && " из " + reserve}
    <ChevronRight className="ml-auto" size={16} aria-hidden />
  </Link>;
}

function Needs({ data }: { data: TodayData }) {
  const forecast = data.forecast;
  if (!forecast?.needs.length) return null;
  const rows = forecast.needs.map((need) => <li key={need.date + need.slot + need.platform}>
    <Link className={styles.need} href={scheduleSlotHref(need.date, need.slot)}>
      <span><strong>{day(need.date)}, {need.time}</strong>
        <span className={styles.meta}>{need.title} · {need.label}{need.material && " · " + need.material}</span>
        <span className={styles.badge} data-tone={need.reason === "reserve" ? "info" : "warning"}>{reasons[need.reason]}</span>
      </span>
      <ChevronRight size={16} aria-hidden />
    </Link>
  </li>);
  return <section className={styles.needs} id="today-needs" tabIndex={-1}>
    <Heading title="Что подготовить" href="/schedule" action="График" />
    <ul>{rows.slice(0, 2)}</ul>
    {rows.length > 2 && <details><summary>Ещё {rows.length - 2} за две недели<ChevronDown size={16} aria-hidden /></summary>
      <ul>{rows.slice(2)}</ul></details>}
    <Reserve ready={data.ready} reserve={data.reserve} />
  </section>;
}

function Cover({ id, format }: Pick<StudioItemSummary, "id" | "format">) {
  const Icon = format === "post" ? SquarePen : contentTypeIcons[format];
  return <span className={styles.cover}>
    <MaterialCover item={id} video={format === "video"}><Icon size={22} strokeWidth={1.75} aria-hidden /></MaterialCover>
  </span>;
}

// The format appears once after the platform links. Keep distinct methods such as Instagram Stories.
function platform(entry: PublicationEntry) {
  const label = publicationLabel(entry.platform_key, entry.publication_method, entry.platform.label);
  const suffix = " · " + formats[entry.material.format];
  return label.endsWith(suffix) ? label.slice(0, -suffix.length) : label;
}

function Platforms({ group, showDeferred }: { group: PublicationEntry[]; showDeferred: boolean }) {
  return <div className={styles.platforms}>
    {group.map((entry) => <Link key={entry.id}
      href={`/studio/${entry.item_id}?platform=${entry.platform_key}#variant-${entry.platform_key}`}>
      {entry.is_pinned && <Pin size={13} aria-label="Закреплено" />}
      <PlatformLabel platformKey={entry.platform_key} label={platform(entry)} />
      {showDeferred && entry.platform_deferred && <span className={styles.badge} data-tone="info">Отложено</span>}
    </Link>)}
  </div>;
}

export function TodayDesk({ data, drafts, userId, children }: {
  data?: TodayData | null; drafts?: StudioItemSummary[] | null; userId?: string; children: ReactNode;
}) {
  const router = useRouter();
  const [expanded, setExpanded] = useState<boolean>();
  const showPublished = expanded ?? Boolean(data?.published.length && !data.today.length);
  const [notice, setNotice] = useState("");
  const [confirming, setConfirming] = useState<PublicationEntry[]>();
  const [refreshing, startRefresh] = useTransition();
  const feedback = useRef<HTMLParagraphElement>(null);

  const agenda = todayAgenda(data?.today ?? []);
  const outstanding = data?.forecast?.needs.filter((need) => need.date === data.date).length ?? 0;
  const zone = data ? zoneLabel(data.timeZone) : "";
  const missedSummary = data && (data.missedCount === data.missedPlatforms
    ? platformCountLabel(data.missedPlatforms) : releaseCountLabel(data.missedCount));

  function release(group: PublicationEntry[], kind: "next" | "later" | "missed" | "deferred" | "future") {
    const first = group[0];
    const hero = kind === "next";
    const missed = kind === "missed";
    const time = first.scheduled_time?.slice(0, 5);
    const when = time ? time + " " + zone : "Без времени";
    const deferred = kind === "deferred";
    const href = "/studio/" + first.item_id;
    const title = <Link href={href}>{first.material.title}</Link>;
    return <div className={hero ? styles.hero : styles.row} key={first.id}>
      <Cover id={first.item_id} format={first.material.format} />
      <div className={styles.copy}>
        {hero && <p className={styles.kicker}><Clock3 size={16} aria-hidden />Ближайшая публикация</p>}
        {hero ? <h2>{title}</h2> : <h3>{title}</h3>}
        <div className={styles.meta}>
          {!missed && <strong>{kind === "future" && day(first.scheduled_on!) + " · "}{when}</strong>}
          <Platforms group={group} showDeferred={kind !== "deferred"} />
          <span>{formats[first.material.format]}</span>
          {first.material.status === "draft" && <span className="text-warning">Черновик</span>}
        </div>
        {missed && <span className={styles.badge} data-tone="warning">
          {day(first.scheduled_on!)} · {when} · Выход не подтверждён
        </span>}
      </div>
      <div className={styles.actions}>
        {missed && <Link className={buttonVariants({ variant: "ghost" })}
          href={group.length <= 20 ? "/schedule#move-missed-" + group.map(({ id }) => id).sort()[0] : "/schedule#schedule-missed"}
          aria-label={`Перенести «${first.material.title}» в графике`}>Перенести</Link>}
        {userId && kind !== "future" && <Button variant={hero ? "default" : deferred ? "ghost" : "outline"}
          className={deferred ? styles.open : undefined} title={deferred ? "Подтвердить выход" : undefined}
          aria-haspopup="dialog" disabled={refreshing}
          aria-label={`Подтвердить выход «${first.material.title}» · ${releaseCountLabel(group.length)}`}
          onClick={() => setConfirming(group)}>
          {deferred ? <ChevronRight size={18} aria-hidden /> : <><Check size={16} aria-hidden />{hero ? "Подтвердить выход" : "Подтвердить"}</>}
        </Button>}
        {hero && <Link href={href} className={buttonVariants({ variant: "outline" })}>Открыть</Link>}
        {kind === "future" && <Link href={href} className={styles.open} aria-label={"Открыть «" + first.material.title + "»"}>
          <ChevronRight size={16} aria-hidden /></Link>}
      </div>
    </div>;
  }

  return <div className={styles.desk}>
    <p ref={feedback} tabIndex={-1} className="text-success text-sm empty:hidden" role="status">{notice}</p>
    <div className={styles.layout}>
      <div className={styles.primary}>
        <section className={styles.card} aria-label="Публикации сегодня">
          {data ? <>
            {agenda.next ? release(agenda.next, "next") : <div>
              <h2>{agenda.deferred.length ? "Выпуски уже в очереди" : data.published.length
                ? "Больше нет назначений на сегодня" : "На сегодня пока нет назначений"}</h2>
              <Link href={agenda.deferred.length ? "#today-deferred" : "/schedule"} className="section-link">
                <CalendarDays size={17} aria-hidden />{agenda.deferred.length ? "К отложенным выпускам" : "Открыть график"}
              </Link>
            </div>}
            {agenda.later.length > 0 && <div className={styles.later}><h2>Ещё сегодня</h2>
              {agenda.later.map((group) => release(group, "later"))}</div>}
            {(agenda.later.length > 0 || outstanding > 0) && <div className={styles.shortcuts}>
              {agenda.later.length > 0 && data.missedCount > 0 && <a href="#today-missed">Пропущено · {data.missedCount}</a>}
              {outstanding > 0 && <a href="#today-needs">Что подготовить сегодня · {releaseCountLabel(outstanding)}</a>}
            </div>}
          </> : <p className={styles.empty}>{data === null ? "Публикации не загрузились. Обновите страницу." : "Подключите рабочую область для планирования публикаций."}</p>}
        </section>
        {data && data.missedCount > 0 && <section className={styles.missed} id="today-missed" tabIndex={-1}>
          <div className={styles.heading}><h2>Требуют внимания</h2>
            <Link href="/schedule#schedule-missed" className={styles.allMissed} aria-label={`Все пропущенные и перенос · ${releaseCountLabel(data.missedCount)}`}>
              {materialCountLabel(data.missedMaterials)} · {missedSummary} <ArrowUpRight size={14} aria-hidden />
            </Link>
          </div>
          {agendaGroups(data.missed).map((group) => release(group, "missed"))}
          {data.missedCount > data.missed.length && <Link className={styles.more} href="/schedule#schedule-missed">
            Все пропущенные · {releaseCountLabel(data.missedCount)} <ArrowUpRight size={15} aria-hidden /></Link>}
        </section>}
        {!!agenda.deferred.length && <section className={styles.deferred} id="today-deferred" tabIndex={-1}>
          <div className={styles.heading}><h2>Отложено на площадке</h2>
            <span className={styles.badge} data-tone="info"><Clock3 size={14} aria-hidden />Сегодня</span></div>
          {agenda.deferred.map((group) => release(group, "deferred"))}
        </section>}
        {data && <section className={styles.history}>
          <button type="button" aria-controls="today-published" aria-expanded={showPublished}
            onClick={() => setExpanded(!showPublished)}>
            <CheckCheck size={18} className="text-success" aria-hidden />Опубликовано сегодня
            <span className={styles.badge}>{data.published.length}</span><ChevronDown className="ml-auto" size={18} aria-hidden />
          </button>
          <div id="today-published" hidden={!showPublished}>
            <div className={styles.shortcuts}>
              <span>К публикации · {data.today.length}</span>
              {data.missedCount ? <a href="#today-missed">Пропущено · {data.missedCount}</a> : <span>Пропущено · 0</span>}
            </div>
            <Heading title="Вышло сегодня" href="/archive" action="Архив" />
            {data.published.length ? <PublicationList entries={data.published} links />
              : <p className={styles.empty}>Сегодня ещё нет опубликованных выпусков.</p>}
          </div>
        </section>}
        {data && <section className={styles.upcoming}>
          <Heading title="Дальше по графику" href="/schedule" action="График" />
          {data.upcoming.length ? agendaGroups(data.upcoming).map((group) => release(group, "future"))
            : <p className={styles.empty}>Будущих назначений пока нет.</p>}
        </section>}
        <div className={styles.ideas}>{children}</div>
      </div>
      <div className={styles.secondary}>
        {data && <><Stock data={data} /><Needs data={data} /></>}
        <section className={styles.drafts}>
          <Heading title="Черновики" href="/studio" action="Все" />
          {drafts?.length ? <ul>{drafts.map((draft) => <li key={draft.id}>
            <Link className={styles.need} href={`/studio/${draft.id}`}>
              <Cover id={draft.id} format={draft.format} />
              <span className="flex-1"><strong>{draft.title}</strong>
                <span className={styles.meta}>{formats[draft.format]}</span></span>
              <ChevronRight size={16} aria-hidden />
            </Link>
          </li>)}</ul> : <p className={styles.empty}>{drafts === null ? "Не удалось загрузить черновики." : "Незавершённых материалов пока нет."}</p>}
        </section>
      </div>
    </div>
    {confirming && data && userId && <MarkPublishedDialog entries={confirming} userId={userId} today={data.date}
      onClose={() => setConfirming(undefined)} onSaved={(saved) => {
        setNotice(`В архиве · ${releaseCountLabel(saved.length)} · ${confirming[0].material.title}`);
        setConfirming(undefined);
        startRefresh(() => router.refresh());
        requestAnimationFrame(() => feedback.current?.focus());
      }} />}
  </div>;
}

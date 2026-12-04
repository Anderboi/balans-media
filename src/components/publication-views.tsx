import { ArrowLeft, ArrowRight, ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { displayDate, httpsLinkSchema, shiftDate, weekStart, type PublicationEntry } from "@/lib/publications";
import { formats } from "@/lib/studio";

const shortDate = { day: "numeric", month: "short" } as const;

export function PublicationList({ entries, date = false, links = false }: {
  entries: PublicationEntry[]; date?: boolean; links?: boolean;
}) {
  return (
    <ul className="publication-list">
      {entries.map((entry) => {
        const posted = httpsLinkSchema.safeParse(entry.published_url);
        const day = entry.published_on ?? entry.scheduled_on;
        return (
          <li key={entry.id}>
            <div>
              <Link className="publication-title" href={`/studio/${entry.item_id}`}>{entry.material.title}</Link>
              <p>{entry.platform.label} · {formats[entry.material.format]}
                {date && day && <> · <time dateTime={day}>{displayDate(day, { ...shortDate, year: links ? "numeric" : undefined })}</time></>}
              </p>
            </div>
            {links && posted.success && <a className="section-link" target="_blank" rel="noreferrer"
              href={posted.data}>Открыть пост <ArrowUpRight size={15} /></a>}
          </li>
        );
      })}
    </ul>
  );
}

export function ScheduleView({ entries, start, today, failed }: {
  entries: PublicationEntry[]; start: string; today: string; failed: boolean;
}) {
  const todayWeek = weekStart(today);
  const days = [...new Set(Array.from({ length: 7 }, (_, index) => shiftDate(start, index)))];
  const reserve = entries.filter((entry) => entry.status === "reserve");

  return (
    <div className="schedule-layout">
      <section className="work-section" aria-labelledby="schedule-week">
        <div className="section-heading studio-heading">
          <h2 id="schedule-week">{displayDate(start, shortDate)} — {displayDate(days.at(-1) ?? start, { ...shortDate, year: "numeric" })}</h2>
          <nav className="studio-actions" aria-label="Недели графика">
            <Link className="week-control" href={`/schedule?week=${weekStart(shiftDate(start, -7))}`} aria-label="Предыдущая неделя"><ArrowLeft size={17} /></Link>
            <Link className="week-control" href={`/schedule?week=${todayWeek}`}>Эта неделя</Link>
            <Link className="week-control" href={`/schedule?week=${weekStart(shiftDate(start, 7))}`} aria-label="Следующая неделя"><ArrowRight size={17} /></Link>
          </nav>
        </div>
        {failed ? <p className="studio-empty" role="alert">Не удалось загрузить график. Обновите страницу.</p> : (
          <ol className="schedule-days">
            {days.map((day) => {
              const scheduled = entries.filter((entry) => entry.scheduled_on === day);
              return (
                <li key={day}>
                  <h3 className={day === today ? "schedule-current" : undefined}>
                    <time dateTime={day}>{displayDate(day, { ...shortDate, weekday: "long" })}</time>
                  </h3>
                  {scheduled.length ? <PublicationList entries={scheduled} /> : <p className="studio-empty">Нет публикаций</p>}
                </li>
              );
            })}
          </ol>
        )}
      </section>
      <section className="work-section" aria-labelledby="schedule-reserve">
        <div className="section-heading"><h2 id="schedule-reserve">Резерв</h2></div>
        {failed ? <p className="studio-empty">Резерв недоступен.</p>
          : reserve.length ? <PublicationList entries={reserve} />
            : <p className="studio-empty">Версии без даты появятся здесь.</p>}
      </section>
    </div>
  );
}

export function ArchiveView({ entries, failed }: { entries: PublicationEntry[]; failed: boolean }) {
  return (
    <section className="work-section" aria-labelledby="archive-published">
      <div className="section-heading"><h2 id="archive-published">Опубликованные выпуски</h2></div>
      {failed ? <p className="studio-empty" role="alert">Не удалось загрузить архив. Обновите страницу.</p>
        : entries.length ? <PublicationList entries={entries} date links />
          : <p className="studio-empty">Здесь появятся выпуски, которые вы отметите опубликованными в Studio.</p>}
    </section>
  );
}

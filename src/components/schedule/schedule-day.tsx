import type { ReactNode } from "react";
import { displayDate } from "@/lib/publications";
import { dayVisualState, type DayCompletion } from "@/lib/schedule-completion";

type ScheduleDayProps = {
  board: boolean;
  onChoose: () => void;
  index: number;
  date: string;
  weekday: string;
  isToday: boolean;
  isPast: boolean;
  completion: DayCompletion;
  isEmpty: boolean;
  emptyDescription?: ReactNode;
  outside?: ReactNode;
  children?: ReactNode;
};

export function ScheduleDay({
  board, onChoose, index, date, weekday, isToday, isPast, completion, isEmpty, emptyDescription, outside, children,
}: ScheduleDayProps) {
  const visual = dayVisualState(completion, isToday, isPast);
  const fullDate = weekday + ", " + displayDate(date, { day: "numeric", month: "long" });
  return <li id={"schedule-day-" + date} tabIndex={-1} className="planner-day" data-today={isToday}
    style={board ? { gridColumn: index + 1 } : undefined}>
    <header>
      <h3>{board ? <button type="button" onClick={onChoose} aria-label={"Открыть в списке · " + fullDate}>
        <time dateTime={date} aria-current={isToday ? "date" : undefined}>{Number(date.slice(-2))}</time>
        <span>{isToday ? "Сегодня" : weekday}</span>
      </button> : <>
        <time dateTime={date} aria-current={isToday ? "date" : undefined}>{fullDate}</time>
        {isToday && <span>Сегодня</span>}
        {isPast && <span className="sr-only">Прошедший день</span>}
      </>}</h3>
      {!completion.noSlots && <small title={visual.label} className={board ? "sr-only" : undefined}>
        {completion.assignedSlots} из {completion.totalSlots}
        {completion.partialSlots > 0 && <> · {completion.partialSlots} частично</>}
      </small>}
    </header>
    <div className="planner-entries">
      {isEmpty ? <div className="planner-empty">Без публикаций{emptyDescription && !board && <p>{emptyDescription}</p>}</div> : children}
      {outside && <section aria-label="Вне шаблона" className="planner-outside">
        <h4 className="mb-2 text-xs text-muted-foreground">Вне шаблона</h4>
        <ul className="space-y-2">{outside}</ul>
      </section>}
    </div>
  </li>;
}

import type { ReactNode } from "react";
import { EmptyState } from "@/components/ui/empty-state";
import { Surface } from "@/components/ui/surface";
import { displayDate } from "@/lib/publications";
import { cn } from "@/lib/utils";

type ScheduleDayProps = {
  date: string;
  weekday: string;
  isToday: boolean;
  isPast: boolean;
  isEmpty: boolean;
  emptyDescription?: ReactNode;
  outside?: ReactNode;
  children?: ReactNode;
};

export function ScheduleDay({
  date, weekday, isToday, isPast, isEmpty, emptyDescription, outside, children,
}: ScheduleDayProps) {
  const dayNumber = displayDate(date, { day: "2-digit" });
  const month = displayDate(date, { month: "short" });
  return <li>
    <Surface variant="panel" className={cn("p-3 @lg:p-4", isToday && "border-accent", isPast && "bg-muted/20")}>
      <div className="grid grid-cols-1 gap-3 @lg:grid-cols-[8.5rem_minmax(0,1fr)] @lg:gap-4">
        <div className="min-w-0">
          <h3 className={cn("leading-tight", isToday ? "text-accent-foreground" : isPast ? "text-muted-foreground" : "text-foreground")}>
            <time dateTime={date} aria-current={isToday ? "date" : undefined}>
              <span className="block font-serif text-3xl">{dayNumber}</span>
              <span className="mt-1 block text-sm font-medium">{weekday}</span>
              <span className="mt-0.5 block text-xs font-normal text-muted-foreground">{month}</span>
            </time>
          </h3>
          {(isToday || isPast) && <p className={cn("mt-1 text-xs", isToday ? "text-accent-foreground" : "text-muted-foreground")}>
            {isToday ? "Сегодня" : "Прошедший день"}
          </p>}
        </div>
        <div className="min-w-0 space-y-2">
          {isEmpty
            ? <EmptyState compact className="border-0 bg-transparent px-0 py-3" title="Без публикаций" description={emptyDescription} />
            : children}
          {outside && <section aria-label="Вне шаблона" className="space-y-2">
            <h4 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Вне шаблона</h4>
            <ul className="space-y-2">{outside}</ul>
          </section>}
        </div>
      </div>
    </Surface>
  </li>;
}

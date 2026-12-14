import { Check } from "lucide-react";
import type { ReactNode } from "react";
import { EmptyState } from "@/components/ui/empty-state";
import { statusToneClass } from "@/components/ui/status";
import { Surface } from "@/components/ui/surface";
import { displayDate } from "@/lib/publications";
import { dayVisualState, type DayCompletion } from "@/lib/schedule-completion";
import { cn } from "@/lib/utils";

const neutralStatusClass = cn("rounded-status", statusToneClass.neutral);

type ScheduleDayProps = {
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
  date, weekday, isToday, isPast, completion, isEmpty, emptyDescription, outside, children,
}: ScheduleDayProps) {
  const dayNumber = displayDate(date, { day: "2-digit" });
  const month = displayDate(date, { month: "short" });
  const visual = dayVisualState(completion, isToday, isPast);
  const borderClass = visual.tone === "accent" ? "border-2 border-accent-foreground shadow-current-day"
    : visual.tone === "success" ? "border-success" : "border-border";
  const statusClass = visual.status === "complete" ? "rounded-control bg-success/10 text-success"
    : visual.status === "partial" ? "rounded-control bg-warning/10 text-warning"
      : neutralStatusClass;
  const numberClass = isToday ? "text-accent-foreground" : isPast ? "text-muted-foreground" : "text-foreground";
  return <li id={"schedule-day-" + date}>
    <Surface variant="panel" className={cn("overflow-hidden", borderClass, isPast && "bg-muted/20")}>
      <header className={cn("flex flex-wrap items-start justify-between gap-3 p-3 @lg:p-4",
        completion.complete && !isToday && "bg-success/5")}>
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          <h3 className="min-w-0">
            <time dateTime={date} aria-current={isToday ? "date" : undefined} className="flex items-baseline gap-2">
              <span className={cn("font-sans text-[44px] font-semibold leading-none tabular-nums md:text-[64px]", numberClass)}>
                {dayNumber}
              </span>
              <span className="min-w-0">
                <span className={cn("block text-sm font-medium leading-tight", numberClass)}>{weekday}</span>
                <span className="mt-0.5 block text-xs font-normal leading-tight text-muted-foreground">{month}</span>
              </span>
            </time>
          </h3>
          {isToday && <span className="rounded-full bg-accent px-2 py-0.5 text-xs font-medium text-accent-foreground">Сегодня</span>}
          {isPast && !isToday && <span className="text-xs text-muted-foreground">Прошедший день</span>}
        </div>
        <div className="ms-auto flex flex-wrap items-center justify-end gap-1">
          <span className={cn("inline-flex min-h-6 shrink-0 items-center gap-1 px-2 py-0.5 text-xs font-medium", statusClass)}>
            {visual.status === "complete" && <Check size={13} aria-hidden="true" />}
            {visual.label}
          </span>
          {completion.partialSlots > 0 && <span className={cn("inline-flex min-h-6 items-center px-2 py-0.5 text-xs font-medium",
            visual.warning ? "rounded-control bg-warning/10 text-warning" : neutralStatusClass)}>
            {completion.partialSlots} частично
          </span>}
        </div>
      </header>
      <div className="px-3 pb-3 @lg:px-4 @lg:pb-4">
        {isEmpty
          ? <EmptyState compact className="border-0 bg-transparent px-0 py-3" title="Без публикаций" description={emptyDescription} />
          : children}
        {outside && <section aria-label="Вне шаблона" className="mt-2 space-y-2">
          <h4 className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Вне шаблона</h4>
          <ul className="space-y-2">{outside}</ul>
        </section>}
      </div>
    </Surface>
  </li>;
}

import type { ReactNode, Ref } from "react";
import { EmptyState } from "@/components/ui/empty-state";
import { SectionHeader } from "@/components/ui/section-header";
import { Surface } from "@/components/ui/surface";
import { ScheduleSearch } from "./schedule-search";

type ScheduleReserveProps = {
  /** «3 материала · 6 выпусков» — actual material and release counts. */
  summary?: string;
  failed: boolean;
  panel?: boolean;
  query: string;
  total: number;
  found: number;
  onQueryChange: (value: string) => void;
  children?: ReactNode;
  dropRef?: (element: Element | null) => void;
  isDropTarget?: boolean;
  detailsOpen?: boolean;
  headingRef?: Ref<HTMLHeadingElement>;
};

export function ScheduleReserve({
  summary, failed, panel, query, total, found, onQueryChange, children, dropRef, isDropTarget, detailsOpen, headingRef,
}: ScheduleReserveProps) {
  const searching = Boolean(query.trim());
  const content = failed ? <p className="mt-3 text-sm text-muted-foreground">Резерв недоступен.</p> : <>
    {(total > 0 || searching) && <div className={panel ? "schedule-reserve-search" : "mt-3"}>
      <ScheduleSearch label="Поиск в резерве" placeholder="Название или площадка" value={query} onChange={onQueryChange} />
      {searching && <p className="mt-2 text-xs text-muted-foreground" role="status">Найдено {found} из {total}</p>}
    </div>}
    {found > 0 ? <ul className={panel ? "mt-3 space-y-2" : "mt-3 space-y-2 xl:max-h-[45vh] xl:overflow-y-auto xl:pr-1"}>
      {children}
    </ul> : total > 0
      ? <p className="schedule-picker-empty mt-3">По этому запросу ничего не найдено.</p>
      : <EmptyState compact dashed className="mt-3" title="Резерв пуст" description="Здесь появятся выпуски без даты." />}
  </>;
  if (panel) return <section aria-labelledby="schedule-reserve-list">
    <h3 ref={headingRef} id="schedule-reserve-list" tabIndex={-1} className="sr-only">Материалы в резерве</h3>
    {content}
  </section>;

  return <section ref={dropRef} data-over={isDropTarget || undefined} data-details-open={detailsOpen || undefined}
    className="schedule-reserve min-w-0 rounded-panel" aria-labelledby="schedule-reserve">
    <Surface variant="panel" className="min-w-0 p-5">
      <SectionHeader id="schedule-reserve" headingRef={headingRef} headingTabIndex={-1} title="Резерв"
        count={failed ? undefined : summary}
        description="Перетащите материал на подходящий слот графика или выберите его вручную." />
      {content}
    </Surface>
  </section>;
}

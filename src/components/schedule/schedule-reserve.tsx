import type { ReactNode, Ref } from "react";
import { EmptyState } from "@/components/ui/empty-state";
import { SectionHeader } from "@/components/ui/section-header";
import { Surface } from "@/components/ui/surface";

type ScheduleReserveProps = {
  /** «3 материала · 6 выпусков» — actual material and release counts. */
  summary?: string;
  failed: boolean;
  children?: ReactNode;
  dropRef?: (element: Element | null) => void;
  isDropTarget?: boolean;
  detailsOpen?: boolean;
  headingRef?: Ref<HTMLHeadingElement>;
};

export function ScheduleReserve({
  summary, failed, children, dropRef, isDropTarget, detailsOpen, headingRef,
}: ScheduleReserveProps) {
  return <section ref={dropRef} data-over={isDropTarget || undefined} data-details-open={detailsOpen || undefined}
    className="schedule-reserve min-w-0 rounded-panel" aria-labelledby="schedule-reserve">
    <Surface variant="panel" className="min-w-0 p-5">
      <SectionHeader id="schedule-reserve" headingRef={headingRef} headingTabIndex={-1} title="Резерв"
        count={failed ? undefined : summary}
        description="Перетащите материал на подходящий слот графика или выберите его вручную." />
      {failed ? <p className="mt-3 text-sm text-muted-foreground">Резерв недоступен.</p>
        : summary ? <ul className="mt-4 space-y-2 xl:max-h-[50vh] xl:overflow-y-auto xl:pr-1">{children}</ul>
          : <EmptyState compact dashed className="mt-4" title="Резерв пуст" description="Здесь появятся выпуски без даты." />}
    </Surface>
  </section>;
}

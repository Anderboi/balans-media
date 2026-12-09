import { ChevronRight, Inbox } from "lucide-react";
import type { ReactNode } from "react";
import { ContentTypeBadge } from "@/components/ui/content-type-badge";
import type { ContentCategory } from "@/components/ui/content-type";
import { PlatformLabel } from "@/components/ui/platform-label";
import type { ScheduleSlot as ScheduleSlotData } from "@/lib/schedule-template";
import { cn } from "@/lib/utils";
import { ScheduleCategoryIcon } from "./schedule-category-icon";
import { scheduleCategoryBadge } from "./schedule-content-category";

type ScheduleSlotProps = {
  slot: ScheduleSlotData;
  category: ContentCategory | null;
  formatLabel: string;
  platforms: { key: string; label: string }[];
  publications?: ReactNode;
  freePlatforms: number;
  dropState?: "available" | "blocked";
  isDropTarget?: boolean;
  disabled?: boolean;
  selected?: boolean;
  onSelect: (trigger: HTMLButtonElement) => void;
  dropRef?: (element: Element | null) => void;
};

export function ScheduleSlot({
  slot, category, formatLabel, platforms, publications, freePlatforms,
  dropState, isDropTarget, disabled, selected = false, onSelect, dropRef,
}: ScheduleSlotProps) {
  const badge = scheduleCategoryBadge(slot.title, slot.format, category, formatLabel);
  const stateClass = isDropTarget ? "border-foreground bg-muted/30 ring-2 ring-foreground/20"
    : dropState === "available" ? "border-dashed border-foreground bg-muted/10"
      : dropState === "blocked" ? "border-dashed border-border bg-muted/30"
        : selected ? "border-accent ring-2 ring-accent/20"
          : freePlatforms > 0 && !publications ? "border-dashed border-border" : "border-border";
  return <section ref={dropRef} id={`schedule-slot-${slot.id}`} aria-labelledby={`schedule-slot-title-${slot.id}`}
    data-format={slot.format} data-disabled={disabled || undefined} data-selected={selected || undefined}
    data-drop={dropState === "available" ? "yes" : dropState === "blocked" ? "no" : undefined}
    data-over={isDropTarget || undefined}
    className={cn("rounded-card border bg-card p-3 transition-colors @lg:p-4", stateClass)}>
    <div className="flex items-start gap-3">
      <ScheduleCategoryIcon category={category} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
          <h4 id={`schedule-slot-title-${slot.id}`} className="min-w-0 flex-1">
            <button type="button" onClick={(event) => onSelect(event.currentTarget)} aria-expanded={selected}
              aria-label={`${selected ? "Закрыть" : "Открыть"} детали публикации «${slot.title}»`}
              className={cn("group flex min-h-11 w-full min-w-0 items-start gap-1 rounded-control py-0.5 text-left text-sm font-medium transition-colors md:min-h-10",
                selected ? "text-accent-foreground" : "text-foreground hover:text-accent-foreground")}>
              <span className="min-w-0 break-words">{slot.title}</span>
              <ChevronRight size={16} aria-hidden="true"
                className={cn("mt-0.5 shrink-0 transition-transform group-hover:translate-x-0.5",
                  selected ? "text-accent-foreground" : "text-muted-foreground")} />
            </button>
          </h4>
          <span className="shrink-0 whitespace-nowrap font-mono text-xs text-muted-foreground">{slot.time} МСК</span>
        </div>
        {slot.description && <p className="mt-1 line-clamp-2 break-words text-sm text-muted-foreground">{slot.description}</p>}
        <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1">
          {badge.show && <ContentTypeBadge category={category ?? "unknown"} label={badge.label} showIcon={false} />}
          {platforms.map(({ key, label }) => <PlatformLabel key={key} label={label} platformKey={key} />)}
        </div>
      </div>
    </div>
    {publications && <ul className="mt-3 space-y-2">{publications}</ul>}
    {freePlatforms > 0 && !publications && <p className="mt-3 flex items-center gap-1.5 text-xs text-muted-foreground">
      <Inbox size={14} aria-hidden="true" />{disabled ? "Свободный слот" : "Свободный слот · перетащите выпуск из резерва"}
    </p>}
    {freePlatforms > 0 && publications && <p className="mt-2 text-xs text-muted-foreground">Есть свободные площадки</p>}
  </section>;
}

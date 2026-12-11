import { AlertTriangle, Check, ChevronRight, CircleDashed } from "lucide-react";
import type { ReactNode } from "react";
import { ContentTypeBadge } from "@/components/ui/content-type-badge";
import type { ContentCategory } from "@/components/ui/content-type";
import type { SlotCompletion } from "@/lib/schedule-completion";
import type { ScheduleSlot as ScheduleSlotData } from "@/lib/schedule-template";
import { cn } from "@/lib/utils";
import { ScheduleCategoryIcon } from "./schedule-category-icon";
import { scheduleCategoryBadge } from "./schedule-content-category";

type ScheduleSlotProps = {
  slot: ScheduleSlotData;
  category: ContentCategory | null;
  formatLabel: string;
  platforms: { key: string; label: string }[];
  completion: SlotCompletion;
  publications?: ReactNode;
  dropState?: "available" | "blocked";
  isDropTarget?: boolean;
  disabled?: boolean;
  past?: boolean;
  selected?: boolean;
  onSelect: (trigger: HTMLButtonElement) => void;
  dropRef?: (element: Element | null) => void;
  onAssign: (trigger: HTMLButtonElement) => void;
  onRegister?: () => void;
};

export function ScheduleSlot({
  slot, category, formatLabel, platforms, completion, publications,
  dropState, isDropTarget, disabled, past, selected = false, onSelect, dropRef,
  onAssign, onRegister,
}: ScheduleSlotProps) {
  const badge = scheduleCategoryBadge(slot.title, slot.format, category, formatLabel);
  const stateClass = isDropTarget ? "border-s-foreground bg-foreground/5 ring-1 ring-inset ring-foreground/25"
    : dropState === "available" ? "border-s-foreground bg-foreground/[0.03]"
      : dropState === "blocked" ? "border-dashed border-s-border bg-muted/15"
        : selected ? "border-s-accent-foreground bg-accent/5"
          : "border-s-transparent";
  const platformStates = [
    { keys: completion.assignedPlatforms, label: "Занято", icon: Check, tone: "text-success" },
    { keys: completion.freePlatforms, label: past ? "Остались свободны" : "Свободно", icon: CircleDashed, tone: "text-muted-foreground" },
    { keys: completion.blockedPlatforms, label: "Занято несовместимым выпуском", icon: AlertTriangle, tone: "text-warning" },
  ];
  return <section ref={dropRef} tabIndex={-1} id={`schedule-slot-${slot.id}`} aria-labelledby={`schedule-slot-title-${slot.id}`}
    data-format={slot.format} data-disabled={disabled || undefined} data-selected={selected || undefined}
    data-drop={dropState === "available" ? "yes" : dropState === "blocked" ? "no" : undefined}
    data-over={isDropTarget || undefined}
    className={cn("border-b border-border/60 border-s-2 py-2.5 transition-colors focus:outline-2 focus:-outline-offset-2 focus:outline-ring last:border-b-0", stateClass)}>
    <div className="grid grid-cols-[3rem_auto_minmax(0,1fr)] items-start gap-x-2.5 gap-y-2 @[34rem]:grid-cols-[3.5rem_auto_minmax(0,1fr)_minmax(12rem,1.15fr)]">
      <time className="pt-0.5 font-mono text-xs font-medium text-foreground">
        {slot.time}
        <span className="mt-0.5 block text-[10px] font-normal text-muted-foreground">МСК</span>
      </time>
      <ScheduleCategoryIcon category={category} className="size-8 rounded-control" />
      <div className="min-w-0">
        <h4 id={`schedule-slot-title-${slot.id}`} className="min-w-0">
          <button type="button" onClick={(event) => onSelect(event.currentTarget)} aria-expanded={selected}
            aria-label={`${selected ? "Закрыть" : "Открыть"} детали публикации «${slot.title}»`}
            className={cn("group flex min-h-10 w-full min-w-0 items-start gap-1 rounded-control py-0.5 text-left text-sm font-medium transition-colors",
              selected ? "text-accent-foreground" : "text-foreground hover:text-accent-foreground")}>
            <span className="min-w-0 break-words">{slot.title}</span>
            <ChevronRight size={15} aria-hidden="true"
              className={cn("mt-0.5 shrink-0 transition-transform group-hover:translate-x-0.5",
                selected ? "text-accent-foreground" : "text-muted-foreground")} />
          </button>
        </h4>
        {badge.show && <ContentTypeBadge category={category ?? "unknown"} label={badge.label} showIcon={false} />}
        <dl aria-label="Площадки слота" className="mt-1 space-y-1 text-xs">
          {platformStates.filter(({ keys }) => keys.length > 0).map(({ keys, label, icon: Icon, tone }) =>
            <div key={label} className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <dt className={cn("inline-flex items-center gap-1 font-medium", tone)}>
                <Icon size={13} aria-hidden="true" />{label}
              </dt>
              <dd className="min-w-0 break-words text-foreground">
                {keys.map((key) => platforms.find((platform) => platform.key === key)?.label ?? key).join(" · ")}
              </dd>
            </div>)}
        </dl>
        {slot.description && <p className="mt-1 line-clamp-1 break-words text-xs text-muted-foreground">{slot.description}</p>}
      </div>
      {(publications || (completion.freePlatforms.length > 0 && (onRegister || !past))) &&
        <div className="col-span-3 min-w-0 space-y-1.5 @[34rem]:col-span-1">
          {publications}
          {completion.freePlatforms.length > 0 && (onRegister || !past) &&
            <div className="flex flex-wrap items-center justify-end gap-1">
              {onRegister && <button type="button" aria-label={`Записать публикацию · ${slot.title}`}
                onClick={onRegister}
                className="inline-flex min-h-10 items-center rounded-control px-2 text-xs font-medium text-accent-foreground transition-colors hover:bg-accent/20 md:min-h-8">
                Записать публикацию
              </button>}
              {!past && <button type="button" disabled={disabled} aria-haspopup="dialog"
                onClick={(event) => onAssign(event.currentTarget)}
                className="inline-flex min-h-10 items-center rounded-control border border-border bg-card px-2 text-xs font-medium text-foreground transition-colors hover:bg-muted disabled:pointer-events-none disabled:opacity-50 md:min-h-8">
                Назначить
              </button>}
            </div>}
        </div>}
    </div>
  </section>;
}

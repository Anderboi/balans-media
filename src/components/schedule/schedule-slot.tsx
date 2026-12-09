import { Inbox, Shapes } from "lucide-react";
import type { ReactNode } from "react";
import { ContentTypeBadge } from "@/components/ui/content-type-badge";
import { contentCategoryMeta, neutralContentCategoryMeta, type ContentCategory } from "@/components/ui/content-type";
import { contentTypeIcons } from "@/components/ui/content-type-icons";
import { PlatformLabel } from "@/components/ui/platform-label";
import type { ScheduleSlot as ScheduleSlotData } from "@/lib/schedule-template";
import { cn } from "@/lib/utils";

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
  dropRef?: (element: Element | null) => void;
};

export function ScheduleSlot({
  slot, category, formatLabel, platforms, publications, freePlatforms, dropState, isDropTarget, disabled, dropRef,
}: ScheduleSlotProps) {
  const Icon = category ? contentTypeIcons[category] : Shapes;
  const meta = category ? contentCategoryMeta[category] : neutralContentCategoryMeta;
  const badgeLabel = slot.format === "post" ? "Пост" : category ? undefined : formatLabel;
  const resolvedBadge = badgeLabel ?? (category ? contentCategoryMeta[category].label : formatLabel);
  const showBadge = resolvedBadge.trim().toLowerCase() !== slot.title.trim().toLowerCase();
  return <section ref={dropRef} id={`schedule-slot-${slot.id}`} aria-labelledby={`schedule-slot-title-${slot.id}`}
    data-format={slot.format} data-disabled={disabled || undefined}
    data-drop={dropState === "available" ? "yes" : dropState === "blocked" ? "no" : undefined}
    data-over={isDropTarget || undefined}
    className={cn(
      "rounded-card border bg-card p-3 transition-colors @lg:p-4",
      isDropTarget ? "border-foreground bg-muted/30 ring-2 ring-foreground/20"
        : dropState === "available" ? "border-dashed border-foreground bg-muted/10"
          : dropState === "blocked" ? "border-dashed border-border bg-muted/30"
            : freePlatforms > 0 && !publications ? "border-dashed border-border" : "border-border",
    )}>
    <div className="flex items-start gap-3">
      <span className={cn("grid size-10 shrink-0 place-items-center rounded-card", meta.className)} aria-hidden="true">
        <Icon size={18} />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
          <h4 id={`schedule-slot-title-${slot.id}`} className="min-w-0 flex-1 break-words text-sm font-medium text-foreground">
            {slot.title}
          </h4>
          <span className="shrink-0 whitespace-nowrap font-mono text-xs text-muted-foreground">{slot.time} МСК</span>
        </div>
        {slot.description && <p className="mt-1 break-words text-sm text-muted-foreground">{slot.description}</p>}
        <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1">
          {showBadge && <ContentTypeBadge category={category ?? "unknown"} label={badgeLabel} showIcon={false} />}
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

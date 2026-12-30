import { useContext } from "react";
import { ScheduleZone } from "./zone";
import { zoneLabel } from "@/lib/workspace-settings";
import { Check, GripVertical } from "lucide-react";
import Link from "next/link";
import { ContentTypeBadge } from "@/components/ui/content-type-badge";
import { PlatformLabel } from "@/components/ui/platform-label";
import { ScheduleReleaseStatus } from "./schedule-release-status";
import { StatusLabel } from "@/components/ui/status-label";
import type { PublicationEntry } from "@/lib/publications";
import { publicationLabel } from "@/lib/publication-methods";
import { formats } from "@/lib/studio";
import { cn } from "@/lib/utils";
import { ScheduleActionMenu, type ScheduleMenuAction } from "./schedule-action-menu";
import { ScheduleCover } from "./schedule-cover";
import { ScheduleCategoryIcon } from "./schedule-category-icon";
import { scheduleCategorySurface } from "./schedule-category-style";
import { scheduleCategoryBadge, scheduleEntryCategory } from "./schedule-content-category";
import { ScheduleReleasePin } from "./schedule-release-pin";

type DragRef = (element: Element | null) => void;

type SchedulePublicationCardProps = {
  entry: PublicationEntry;
  variant: "nested" | "reserve" | "outside" | "overlay";
  dragRef: DragRef;
  handleRef: DragRef;
  isDragging?: boolean;
  disabled?: boolean;
  actions?: ScheduleMenuAction[];
  showCategory?: boolean;
};

export function SchedulePublicationCard({
  entry, variant, dragRef, handleRef, isDragging, disabled, actions, showCategory,
}: SchedulePublicationCardProps) {
  const zone = zoneLabel(useContext(ScheduleZone));
  const category = scheduleEntryCategory(entry);
  const badge = scheduleCategoryBadge(entry.material.title, entry.material.format, category, formats[entry.material.format]);
  const platformLabel = publicationLabel(entry.platform_key, entry.publication_method, entry.platform.label);
  const menu = actions && <ScheduleActionMenu label={`Действия выпуска «${entry.material.title}» · ${platformLabel}`} actions={actions} />;

  if (variant === "reserve") {
    return <li ref={dragRef} data-dragging={isDragging || undefined}
      className={cn("rounded-card border border-border bg-card p-3", isDragging && "opacity-0")}>
      <div className="flex items-start gap-2">
        <button ref={handleRef} type="button" className="schedule-drag-handle -ms-1" disabled={disabled}
          aria-label={`Перетащить «${entry.material.title}» · ${platformLabel}`} aria-describedby="schedule-drag-instructions">
          <GripVertical size={17} aria-hidden="true" />
        </button>
        <ScheduleCover entry={entry}><ScheduleCategoryIcon category={category} /></ScheduleCover>
        <div className="min-w-0 flex-1">
          <Link className="publication-title" href={`/studio/${entry.item_id}`}>{entry.material.title}</Link>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
            {badge.show && <ContentTypeBadge category={category ?? "unknown"} label={badge.label} showIcon={false} />}
            <PlatformLabel label={platformLabel} platformKey={entry.platform_key} />
          </div>
        </div>
        {menu}
      </div>
    </li>;
  }

  if (variant === "overlay") {
    return <div aria-hidden="true" data-drag-overlay
      className="w-[308px] max-w-[calc(100vw-2rem)] rounded-card border border-accent bg-card p-3 ring-2 ring-accent/20">
      <div className="flex items-start gap-2">
        <ScheduleCover entry={entry}><ScheduleCategoryIcon category={category} /></ScheduleCover>
        <div className="min-w-0 flex-1">
          <p className="publication-title">{entry.material.title}</p>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
            {badge.show && <ContentTypeBadge category={category ?? "unknown"} label={badge.label} showIcon={false} />}
            <PlatformLabel label={platformLabel} platformKey={entry.platform_key} />
          </div>
        </div>
      </div>
    </div>;
  }

  if (variant === "nested") {
    const surface = scheduleCategorySurface(category);
    return <li ref={dragRef} data-dragging={isDragging || undefined}
      className={cn("rounded-control border p-2", surface.border, surface.background, isDragging && "opacity-0")}>
      <div className="flex items-start gap-2">
        <button ref={handleRef} type="button" className="schedule-drag-handle -ms-1" disabled={disabled}
          aria-label={`Перетащить «${entry.material.title}» · ${platformLabel}`} aria-describedby="schedule-drag-instructions">
          <GripVertical size={15} aria-hidden="true" />
        </button>
        <ScheduleCover entry={entry} className="size-7 rounded-control"><ScheduleCategoryIcon category={category} className="size-7 rounded-control" /></ScheduleCover>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-start justify-between gap-x-2 gap-y-1">
            <Link className="min-w-0 break-words text-sm font-medium text-foreground underline-offset-2 hover:text-accent-foreground hover:underline"
              href={`/studio/${entry.item_id}`}>{entry.material.title}</Link>
            <span className={cn("inline-flex shrink-0 items-center gap-1 text-[11px]",
              entry.status === "published" ? "text-success" : "text-muted-foreground")}>
              <Check size={12} aria-hidden="true" />{entry.status === "published" ? "Опубликовано" : entry.platform_deferred ? "Отложено" : "Назначено"}
            </span>
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
            <PlatformLabel label={platformLabel} platformKey={entry.platform_key} />
          </div>
        </div>
        {menu}
      </div>
    </li>;
  }

  const time = entry.scheduled_time ? `${entry.scheduled_time.slice(0, 5)} ${zone}` : null;
  return <li ref={dragRef} data-dragging={isDragging || undefined}
    className={cn("rounded-control border border-border bg-background/60 p-2.5", isDragging && "opacity-0")}>
    <div className="flex items-start gap-2">
      <button ref={handleRef} type="button" className="schedule-drag-handle -ms-1" disabled={disabled}
        aria-label={`Перетащить «${entry.material.title}» · ${platformLabel}`} aria-describedby="schedule-drag-instructions">
        <GripVertical size={17} aria-hidden="true" />
      </button>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-start justify-between gap-x-2 gap-y-1">
          <Link className="min-w-0 break-words text-sm font-medium text-foreground underline-offset-2 hover:text-accent-foreground hover:underline"
            href={`/studio/${entry.item_id}`}>{entry.material.title}</Link>
          {entry.platform_deferred ? <ScheduleReleaseStatus status={entry.status} deferred /> : <StatusLabel group="publication" status={entry.status} />}
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
          {showCategory && badge.show && <ContentTypeBadge category={category ?? "unknown"}
            label={badge.label} showIcon={false} />}
          <PlatformLabel label={platformLabel} platformKey={entry.platform_key} />
          {entry.is_pinned && <ScheduleReleasePin />}
          {!showCategory && <>
            <span aria-hidden="true">·</span>
            <span>{formats[entry.material.format]}</span>
          </>}
          {variant === "outside" && time && <>
            <span aria-hidden="true">·</span>
            <span className="font-mono">{time}</span>
          </>}
        </div>
      </div>
      {menu}
    </div>
  </li>;
}

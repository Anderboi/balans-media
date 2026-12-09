import { GripVertical } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { ContentTypeBadge } from "@/components/ui/content-type-badge";
import { PlatformLabel } from "@/components/ui/platform-label";
import { StatusLabel } from "@/components/ui/status-label";
import type { PublicationEntry } from "@/lib/publications";
import { formats } from "@/lib/studio";
import { cn } from "@/lib/utils";
import { scheduleContentCategory } from "./schedule-content-category";

type DragRef = (element: Element | null) => void;

type SchedulePublicationCardProps = {
  entry: PublicationEntry;
  variant: "nested" | "reserve" | "outside";
  dragRef: DragRef;
  handleRef: DragRef;
  isDragging?: boolean;
  disabled?: boolean;
  actions?: ReactNode;
  picker?: ReactNode;
  showCategory?: boolean;
};

export function SchedulePublicationCard({
  entry, variant, dragRef, handleRef, isDragging, disabled, actions, picker, showCategory,
}: SchedulePublicationCardProps) {
  if (variant === "reserve") {
    return <li ref={dragRef} className="schedule-card" data-dragging={isDragging || undefined}>
      <button ref={handleRef} type="button" className="schedule-drag-handle" disabled={disabled}
        aria-label={`Перетащить «${entry.material.title}» · ${entry.platform.label}`} aria-describedby="schedule-drag-instructions">
        <GripVertical size={17} aria-hidden="true" />
      </button>
      <div>
        <Link className="publication-title" href={`/studio/${entry.item_id}`}>{entry.material.title}</Link>
        <p className="muted">{entry.platform.label} · {formats[entry.material.format]}{entry.scheduled_time && ` · ${entry.scheduled_time.slice(0, 5)} МСК`}</p>
      </div>
      {actions && <div className="schedule-card-actions">{actions}</div>}
      {picker && <div className="schedule-picker">{picker}</div>}
    </li>;
  }

  const category = scheduleContentCategory(entry.material.format, [entry.platform_key]);
  const badgeLabel = entry.material.format === "post" ? "Пост" : category ? undefined : formats[entry.material.format];
  const time = entry.scheduled_time ? `${entry.scheduled_time.slice(0, 5)} МСК` : null;
  return <li ref={dragRef} data-dragging={isDragging || undefined}
    className={cn("rounded-control border border-border bg-background/60 p-2.5", isDragging && "border-accent")}>
    <div className="flex items-start gap-2">
      <button ref={handleRef} type="button" className="schedule-drag-handle -ms-1" disabled={disabled}
        aria-label={`Перетащить «${entry.material.title}» · ${entry.platform.label}`} aria-describedby="schedule-drag-instructions">
        <GripVertical size={17} aria-hidden="true" />
      </button>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-start justify-between gap-x-2 gap-y-1">
          <Link className="min-w-0 break-words text-sm font-medium text-foreground underline-offset-2 hover:text-accent-foreground hover:underline"
            href={`/studio/${entry.item_id}`}>{entry.material.title}</Link>
          <StatusLabel group="publication" status={entry.status} />
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
          {showCategory && <ContentTypeBadge category={category ?? "unknown"}
            label={badgeLabel} showIcon={false} />}
          <PlatformLabel label={entry.platform.label} platformKey={entry.platform_key} />
          {!showCategory && <>
            <span aria-hidden="true">·</span>
            <span>{formats[entry.material.format]}</span>
          </>}
          {variant === "outside" && time && <>
            <span aria-hidden="true">·</span>
            <span className="font-mono">{time}</span>
          </>}
        </div>
        {actions && <div className="mt-2 flex flex-wrap items-center gap-1">{actions}</div>}
        {picker && <div className="schedule-picker mt-2">{picker}</div>}
      </div>
    </div>
  </li>;
}

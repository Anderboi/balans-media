import { Check, GripVertical, MoreHorizontal } from "lucide-react";
import Link from "next/link";
import { Fragment, type ReactNode } from "react";
import { ContentTypeBadge } from "@/components/ui/content-type-badge";
import { PlatformLabel } from "@/components/ui/platform-label";
import { publicationLabel } from "@/lib/publication-methods";
import { platformCountLabel, releaseCountLabel, type GroupPlatform, type MaterialGroup } from "@/lib/schedule-grouping";
import { formats } from "@/lib/studio";
import { cn } from "@/lib/utils";
import { ScheduleCategoryIcon } from "./schedule-category-icon";
import { scheduleCategorySurface } from "./schedule-category-style";
import { scheduleGroupCategory } from "./schedule-content-category";
import { ScheduleReleaseStatus } from "./schedule-release-status";

type DragRef = (element: Element | null) => void;

type ScheduleGroupCardProps = {
  group: MaterialGroup;
  variant: "reserve" | "nested" | "overlay";
  dragRef: DragRef;
  handleRef: DragRef;
  isDragging?: boolean;
  disabled?: boolean;
  primaryAction?: ReactNode;
  menu?: ReactNode;
  picker?: ReactNode;
  individuals?: ReactNode;
};

function platformLabel(platform: GroupPlatform) {
  return publicationLabel(platform.platformKey, platform.method, platform.label);
}

function PlatformList({ platforms, className }: { platforms: GroupPlatform[]; className?: string }) {
  return <div className={cn("flex flex-wrap items-center gap-x-1.5 gap-y-1", className)}>
    {platforms.map((platform, index) => <Fragment key={platform.key}>
      {index > 0 && <span aria-hidden="true" className="text-muted-foreground">·</span>}
      <PlatformLabel label={platformLabel(platform)} platformKey={platform.platformKey} />
    </Fragment>)}
  </div>;
}

function GroupStatus({ group }: { group: MaterialGroup }) {
  if (group.allPublished) {
    return <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium text-success">
      <Check size={12} aria-hidden="true" />Опубликовано
    </span>;
  }
  return <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium text-muted-foreground">
    <Check size={12} aria-hidden="true" />Назначено
  </span>;
}

function DragHandle({ handleRef, group, disabled, describedBy }: {
  handleRef: DragRef;
  group: MaterialGroup;
  disabled: boolean;
  describedBy?: string;
}) {
  const movable = group.movable.length;
  return <button ref={handleRef} type="button" className="schedule-drag-handle -ms-1" disabled={disabled || movable === 0}
    aria-label={movable
      ? `Перетащить группу «${group.title}»: ${releaseCountLabel(movable)}`
      : `Группа «${group.title}» не содержит переносимых выпусков`}
    aria-describedby={describedBy}>
    <GripVertical size={17} aria-hidden="true" />
  </button>;
}

function GroupMenu({ children }: { children: ReactNode }) {
  return <details className="min-w-0">
    <summary className="inline-flex min-h-10 cursor-pointer list-none items-center gap-1 rounded-control px-2 text-xs text-muted-foreground hover:bg-muted md:min-h-8 [&::-webkit-details-marker]:hidden">
      <MoreHorizontal size={14} aria-hidden="true" /> Действия
    </summary>
    <div className="mt-1 flex flex-wrap items-center gap-1">{children}</div>
  </details>;
}

export function ScheduleGroupCard({
  group, variant, dragRef, handleRef, isDragging, disabled = false,
  primaryAction, menu, picker, individuals,
}: ScheduleGroupCardProps) {
  const category = scheduleGroupCategory(group);
  const count = group.releases.length;

  if (variant === "overlay") {
    return <div aria-hidden="true" data-drag-overlay
      className={cn("w-[340px] max-w-[calc(100vw-2rem)] rounded-card border bg-card p-3 shadow-lg ring-2 ring-accent/20",
        scheduleCategorySurface(category).border)}>
      <div className="flex items-start gap-2">
        <ScheduleCategoryIcon category={category} />
        <div className="min-w-0 flex-1">
          <p className="publication-title">{group.title}</p>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
            <ContentTypeBadge category={category ?? "unknown"} label={formats[group.format]} showIcon={false} />
            <span aria-hidden="true">·</span>
            <span>{releaseCountLabel(count)}</span>
          </div>
          <PlatformList platforms={group.platformEntries} className="mt-1" />
          {group.movable.length < count && <p className="mt-1 text-[11px] font-medium text-success">
            Опубликовано: {count - group.movable.length} · не переносится
          </p>}
        </div>
      </div>
    </div>;
  }

  if (variant === "reserve") {
    return <li ref={dragRef} data-dragging={isDragging || undefined}
      className={cn("rounded-card border border-border bg-card p-3", isDragging && "opacity-0")}>
      <div className="flex items-start gap-2">
        <DragHandle handleRef={handleRef} group={group} disabled={disabled} describedBy="schedule-drag-instructions" />
        <ScheduleCategoryIcon category={category} />
        <div className="min-w-0 flex-1">
          <Link className="publication-title" href={`/studio/${group.itemId}`}>{group.title}</Link>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
            <ContentTypeBadge category={category ?? "unknown"} label={formats[group.format]} showIcon={false} />
            {count > 1 && <>
              <span aria-hidden="true">·</span>
              <span>{releaseCountLabel(count)}</span>
            </>}
          </div>
          <PlatformList platforms={group.platformEntries} className="mt-1" />
        </div>
      </div>
      {(primaryAction || menu) && <div className="mt-2 flex flex-wrap items-center gap-1">
        {primaryAction}
        {menu && <GroupMenu>{menu}</GroupMenu>}
      </div>}
      {individuals && <div className="mt-2 space-y-1.5">{individuals}</div>}
      {picker && <div className="mt-2">{picker}</div>}
    </li>;
  }

  const surface = scheduleCategorySurface(category);
  return <li ref={dragRef} data-dragging={isDragging || undefined}
    className={cn("rounded-control border p-2", surface.border, surface.background, isDragging && "opacity-0")}>
    <div className="flex items-start gap-2">
      <DragHandle handleRef={handleRef} group={group} disabled={disabled} describedBy="schedule-drag-instructions" />
      <ScheduleCategoryIcon category={category} className="size-7 rounded-control" />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-start justify-between gap-x-2 gap-y-1">
          <Link className="min-w-0 break-words text-sm font-medium text-foreground underline-offset-2 hover:text-accent-foreground hover:underline"
            href={`/studio/${group.itemId}`}>{group.title}</Link>
          <GroupStatus group={group} />
        </div>
        <p className="mt-0.5 text-[11px] text-muted-foreground">
          {platformCountLabel(group.platformKeys.length)}
          {group.movable.length < count && ` · опубликовано: ${count - group.movable.length} · не переносится`}
        </p>
        <ul className="mt-1 space-y-1">
          {group.releases.map((release) => <li key={release.id}
            className="flex min-w-0 flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
            <PlatformLabel label={publicationLabel(release.platform_key, release.publication_method, release.platform.label)}
              platformKey={release.platform_key} />
            <ScheduleReleaseStatus status={release.status} />
          </li>)}
        </ul>
        {(menu || individuals || picker) && <div className="mt-1">
          {menu && <GroupMenu>{menu}</GroupMenu>}
          {individuals && <div className="mt-1 space-y-1.5">{individuals}</div>}
          {picker && <div className="mt-1">{picker}</div>}
        </div>}
      </div>
    </div>
  </li>;
}

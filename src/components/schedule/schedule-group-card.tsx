import { GripVertical } from "lucide-react";
import Link from "next/link";
import { Fragment, type ReactNode } from "react";
import { ContentTypeBadge } from "@/components/ui/content-type-badge";
import { PlatformLabel } from "@/components/ui/platform-label";
import type { PublicationEntry } from "@/lib/publications";
import { publicationLabel } from "@/lib/publication-methods";
import { releaseCountLabel, type GroupPlatform, type MaterialGroup } from "@/lib/schedule-grouping";
import { formats } from "@/lib/studio";
import { cn } from "@/lib/utils";
import { ScheduleActionMenu, type ScheduleMenuAction } from "./schedule-action-menu";
import { ScheduleCover } from "./schedule-cover";
import { ScheduleCategoryIcon } from "./schedule-category-icon";
import { scheduleCategorySurface } from "./schedule-category-style";
import { scheduleGroupCategory } from "./schedule-content-category";
import { ScheduleReleasePin } from "./schedule-release-pin";
import { ScheduleReleaseStatus } from "./schedule-release-status";
import { PublishedReleaseDetails } from "./published-release-details";

type DragRef = (element: Element | null) => void;

type ScheduleGroupCardProps = {
  group: MaterialGroup;
  variant: "reserve" | "nested" | "overlay" | "outside";
  dragRef?: DragRef;
  handleRef?: DragRef;
  isDragging?: boolean;
  disabled?: boolean;
  primaryAction?: ReactNode;
  menu?: ScheduleMenuAction[];
  individuals?: ReactNode;
  pinAction?: (release: PublicationEntry) => ScheduleMenuAction;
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

function DragHandle({ handleRef, group, disabled, describedBy }: {
  handleRef?: DragRef;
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

export function ScheduleGroupCard({
  group, variant, dragRef, handleRef, isDragging, disabled = false,
  primaryAction, menu, individuals, pinAction,
}: ScheduleGroupCardProps) {
  const category = scheduleGroupCategory(group);
  const count = group.releases.length;

  if (variant === "overlay") {
    return <div aria-hidden="true" data-drag-overlay
      className={cn("w-[340px] max-w-[calc(100vw-2rem)] rounded-card border bg-card p-3 shadow-lg ring-2 ring-accent/20",
        scheduleCategorySurface(category).border)}>
      <div className="flex items-start gap-2">
        <ScheduleCover entry={group.releases[0]}><ScheduleCategoryIcon category={category} /></ScheduleCover>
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
        {handleRef && <DragHandle handleRef={handleRef} group={group} disabled={disabled} describedBy="schedule-drag-instructions" />}
        <ScheduleCover entry={group.releases[0]}><ScheduleCategoryIcon category={category} /></ScheduleCover>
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
      {(primaryAction || menu) && <div className="mt-2 flex items-center gap-1">
        {primaryAction}
        {menu && <ScheduleActionMenu label={`Действия материала «${group.title}»`} actions={menu} />}
      </div>}
      {individuals && <div className="mt-2 space-y-1.5">{individuals}</div>}
    </li>;
  }

  const pinned = group.releases.some(entry => entry.is_pinned);
  const mixed = group.published.length > 0 && !group.allPublished;
  return <li ref={dragRef} data-dragging={isDragging || undefined} data-format={group.format}
    className={cn("planner-material", isDragging && "opacity-0")}>
    <ScheduleCover entry={group.releases[0]} className="planner-cover">
      <ScheduleCategoryIcon category={category} className="planner-placeholder" />
    </ScheduleCover>
    <div className="planner-copy">
      <Link href={`/studio/${group.itemId}`}>{group.title}</Link>
      <p>{formats[group.format]} · {group.platformEntries.map(platformLabel).join(" · ")}</p>
      {group.releases.some(release => release.platform_deferred) && !group.releases.every(release => release.platform_deferred) &&
        <p>Отложено · {group.releases.filter(release => release.platform_deferred).map(row => publicationLabel(row.platform_key, row.publication_method, row.platform.label)).join(" · ")}</p>}
      {group.releases[0]?.material.planning_note && <p className="line-clamp-3 whitespace-pre-wrap">{group.releases[0].material.planning_note}</p>}
    </div>
    <div className="planner-state">
      {pinned && <ScheduleReleasePin />}
      {mixed ? <span className="planner-mixed">Вышло {group.published.length} из {count}</span>
        : <ScheduleReleaseStatus className={group.allPublished ? "planner-done" : "planner-planned"}
            deferred={group.releases.every(release => release.platform_deferred)}
            status={group.allPublished ? "published" : "scheduled"} />}
      {group.movable.length > 0 && handleRef && <DragHandle handleRef={handleRef} group={group} disabled={disabled}
        describedBy="schedule-drag-instructions" />}
      {menu && <ScheduleActionMenu label={`Действия материала «${group.title}»`} actions={menu} />}
    </div>
    <details className="planner-releases">
      <summary>{group.allPublished ? "Даты и ссылки" : "По площадкам"}</summary>
        <ul className="mt-1 divide-y divide-border/60">
          {group.releases.map((release) => {
            const label = publicationLabel(release.platform_key, release.publication_method, release.platform.label);
            return <li key={release.id} className="flex min-w-0 flex-wrap items-center justify-between gap-x-2 gap-y-0.5 py-1">
              <div className="flex min-w-0 items-center gap-1">
                <PlatformLabel label={label} platformKey={release.platform_key} />
                {release.is_pinned && <ScheduleReleasePin />}
              </div>
              {release.status === "published"
                ? <PublishedReleaseDetails entry={release} platformLabel={label} showStatus={!group.allPublished} />
                : <div className="flex items-center gap-1">
                  <ScheduleReleaseStatus status={release.status} deferred={release.platform_deferred} />
                  {release.status === "scheduled" && pinAction &&
                    <ScheduleActionMenu label={`Действия выпуска «${group.title}» · ${label}`} actions={[pinAction(release)]} />}
                </div>}
            </li>;
          })}
        </ul>
    </details>
    {primaryAction}
    {individuals && <div className="planner-individuals">{individuals}</div>}
  </li>;
}

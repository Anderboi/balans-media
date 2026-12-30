import Link from "next/link";
import { PlatformLabel } from "@/components/ui/platform-label";
import { publicationLabel } from "@/lib/publication-methods";
import type { PublicationEntry } from "@/lib/publications";
import { formats } from "@/lib/studio";
import { PublishedReleaseDetails } from "./published-release-details";
import { ScheduleActionMenu, type ScheduleMenuAction } from "./schedule-action-menu";
import { ScheduleReleaseStatus } from "./schedule-release-status";
import { ScheduleReleasePin } from "./schedule-release-pin";

type ScheduleReleaseRowProps = {
  entry: PublicationEntry;
  actions?: ScheduleMenuAction[];
};

/**
 * Individual release management inside an expanded material group. It keeps
 * the old per-release actions available without becoming a second group.
 */
export function ScheduleReleaseRow({ entry, actions }: ScheduleReleaseRowProps) {
  const label = publicationLabel(entry.platform_key, entry.publication_method, entry.platform.label);
  return <div className="rounded-control border border-border/70 bg-card/70 p-2">
    <div className="flex min-w-0 flex-wrap items-start justify-between gap-x-2 gap-y-1">
      <Link className="min-w-0 break-words text-xs font-medium text-foreground underline-offset-2 hover:text-accent-foreground hover:underline"
        href={`/studio/${entry.item_id}`}>{entry.material.title}</Link>
      <div className="flex items-center gap-1.5">
        <ScheduleReleaseStatus status={entry.status} deferred={entry.platform_deferred} />
        {actions && <ScheduleActionMenu label={`Действия выпуска · ${label}`} actions={actions} />}
      </div>
    </div>
    <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
      <PlatformLabel label={label} platformKey={entry.platform_key} />
      {entry.is_pinned && <ScheduleReleasePin />}
      <span aria-hidden="true">·</span>
      <span>{formats[entry.material.format]}</span>
    </div>
    {entry.status === "published" && <PublishedReleaseDetails entry={entry} platformLabel={label} />}
  </div>;
}

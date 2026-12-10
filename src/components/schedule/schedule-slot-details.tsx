import { X } from "lucide-react";
import Link from "next/link";
import { ContentTypeBadge } from "@/components/ui/content-type-badge";
import type { ContentCategory } from "@/components/ui/content-type";
import { EmptyState } from "@/components/ui/empty-state";
import { IconButton } from "@/components/ui/icon-button";
import { PlatformLabel } from "@/components/ui/platform-label";
import { SectionHeader } from "@/components/ui/section-header";
import { StatusLabel } from "@/components/ui/status-label";
import { Surface } from "@/components/ui/surface";
import { displayDate, type PublicationEntry } from "@/lib/publications";
import { publicationLabel } from "@/lib/publication-methods";
import type { ScheduleSlot } from "@/lib/schedule-template";
import { formats } from "@/lib/studio";
import { ScheduleCategoryIcon } from "./schedule-category-icon";
import { scheduleCategoryBadge } from "./schedule-content-category";

type ScheduleSlotDetailsProps = {
  slot: ScheduleSlot;
  date: string;
  weekday: string;
  category: ContentCategory | null;
  formatLabel: string;
  platforms: { key: string; label: string }[];
  entries: PublicationEntry[];
  onClose: () => void;
};

export function ScheduleSlotDetails({
  slot, date, weekday, category, formatLabel, platforms, entries, onClose,
}: ScheduleSlotDetailsProps) {
  const badge = scheduleCategoryBadge(slot.title, slot.format, category, formatLabel);
  return <section aria-label="Детали публикации" data-slot-details tabIndex={-1}
    onKeyDown={(event) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      onClose();
    }}>
    <Surface variant="panel" className="p-5">
      <SectionHeader title="Детали публикации"
        actions={<IconButton label="Закрыть детали публикации" icon={X} variant="ghost" onClick={onClose} />} />
      <div className="mt-4 rounded-card border border-border bg-muted/20 p-3">
        <div className="flex items-start gap-3">
          <ScheduleCategoryIcon category={category} />
          <div className="min-w-0 flex-1">
            <h3 className="break-words text-base font-medium text-foreground">{slot.title}</h3>
            {badge.show && <div className="mt-1">
              <ContentTypeBadge category={category ?? "unknown"} label={badge.label} showIcon={false} />
            </div>}
          </div>
        </div>
      </div>
      <dl className="mt-4 grid gap-3 text-sm">
        <div>
          <dt className="text-xs text-muted-foreground">День недели</dt>
          <dd className="mt-0.5 font-medium text-foreground">{weekday}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Дата</dt>
          <dd className="mt-0.5 text-foreground">{displayDate(date, { day: "numeric", month: "long", year: "numeric" })}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Время публикации</dt>
          <dd className="mt-0.5 font-mono text-foreground">{slot.time} МСК</dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Часовой пояс</dt>
          <dd className="mt-0.5 text-foreground">Москва (МСК)</dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Площадки</dt>
          <dd className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
            {platforms.map(({ key, label }) => <PlatformLabel key={key} label={label} platformKey={key} />)}
          </dd>
        </div>
      </dl>
      <div className="mt-5">
        <h4 className="text-sm font-medium text-foreground">Описание публикации</h4>
        <p className="mt-1 whitespace-pre-wrap break-words text-sm text-muted-foreground">
          {slot.description || "Описание не добавлено"}
        </p>
      </div>
      <div className="mt-5">
        <h4 className="text-sm font-medium text-foreground">Связанные выпуски</h4>
        {entries.length ? <ul className="mt-2 space-y-2">
          {entries.map((entry) => <li key={entry.id} className="rounded-card border border-border bg-background/60 p-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <Link className="min-w-0 break-words text-sm font-medium text-foreground underline-offset-2 hover:text-accent-foreground hover:underline"
                href={`/studio/${entry.item_id}`}>{entry.material.title}</Link>
              <StatusLabel group="publication" status={entry.status} />
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
              <PlatformLabel label={publicationLabel(entry.platform_key, entry.publication_method, entry.platform.label)}
                platformKey={entry.platform_key} />
              <span aria-hidden="true">·</span>
              <span>{formats[entry.material.format]}</span>
            </div>
          </li>)}
        </ul> : <EmptyState compact className="mt-2 border-0 bg-transparent px-0 py-3"
          title="В этом слоте пока нет выпусков" />}
      </div>
    </Surface>
  </section>;
}

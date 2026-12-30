import { Zone } from "./zone";
import { Copy, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { ContentTypeBadge } from "@/components/ui/content-type-badge";
import type { ContentCategory } from "@/components/ui/content-type";
import { EmptyState } from "@/components/ui/empty-state";
import { IconButton } from "@/components/ui/icon-button";
import { PlatformLabel } from "@/components/ui/platform-label";
import { SectionHeader } from "@/components/ui/section-header";
import { Surface } from "@/components/ui/surface";
import { displayDate, type PublicationEntry } from "@/lib/publications";
import { publicationLabel } from "@/lib/publication-methods";
import { groupByMaterial, platformCountLabel } from "@/lib/schedule-grouping";
import type { ScheduleSlot } from "@/lib/schedule-template";
import { formats } from "@/lib/studio";
import { ScheduleCategoryIcon } from "./schedule-category-icon";
import { scheduleCategoryBadge, scheduleGroupCategory } from "./schedule-content-category";
import { PublishedReleaseDetails } from "./published-release-details";
import { ScheduleReleaseStatus } from "./schedule-release-status";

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

function ScheduleBrief({ title, formatLabel, platforms, brief }: {
  title: string;
  formatLabel: string;
  platforms: ScheduleSlotDetailsProps["platforms"];
  brief: string;
}) {
  const [feedback, setFeedback] = useState<{ message: string; error?: boolean }>();

  async function copyBrief() {
    try {
      const context = [formatLabel, platforms.map(({ label }) => label).join(", ")].filter(Boolean).join(" · ");
      await navigator.clipboard.writeText([`Рубрика «${title}»`, context, brief].join("\n\n"));
      setFeedback({ message: "Задание скопировано." });
    } catch {
      setFeedback({ message: "Не удалось скопировать. Выделите текст задания и скопируйте его вручную.", error: true });
    }
  }

  return <div className="mt-5">
    <h4 className="text-sm font-medium text-foreground">Подробное описание</h4>
    <p className="mt-1 whitespace-pre-wrap break-words text-sm text-foreground">{brief}</p>
    <Button variant="outline" className="mt-3 min-h-9" onClick={() => void copyBrief()}>
      <Copy size={15} aria-hidden="true" />Копировать задание для ИИ
    </Button>
    {feedback && <p className={feedback.error ? "form-error" : "mt-1 text-xs text-muted-foreground"}
      role={feedback.error ? "alert" : "status"}>{feedback.message}</p>}
  </div>;
}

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
          <dd className="mt-0.5 font-mono text-foreground">{slot.time} <Zone /></dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Часовой пояс</dt>
          <dd className="mt-0.5 text-foreground"><Zone /></dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Площадки</dt>
          <dd className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
            {platforms.map(({ key, label }) => <PlatformLabel key={key} label={label} platformKey={key} />)}
          </dd>
        </div>
      </dl>
      {slot.description && <div className="mt-5">
        <h4 className="text-sm font-medium text-foreground">Краткое описание</h4>
        <p className="mt-1 whitespace-pre-wrap break-words text-sm text-muted-foreground">{slot.description}</p>
      </div>}
      {slot.brief && <ScheduleBrief key={`${date}/${slot.id}`} title={slot.title} formatLabel={formatLabel}
        platforms={platforms} brief={slot.brief} />}
      <div className="mt-5">
        <h4 className="text-sm font-medium text-foreground">Связанные материалы</h4>
        {entries.length ? <ul className="mt-2 space-y-2">
          {groupByMaterial(entries).map((group) => <li key={group.itemId}
            className="rounded-card border border-border bg-background/60 p-3">
            <div className="flex items-start gap-2">
              <ScheduleCategoryIcon category={scheduleGroupCategory(group)} className="size-7 rounded-control" />
              <div className="min-w-0 flex-1">
                <Link className="min-w-0 break-words text-sm font-medium text-foreground underline-offset-2 hover:text-accent-foreground hover:underline"
                  href={`/studio/${group.itemId}`}>{group.title}</Link>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {formats[group.format]} · {platformCountLabel(group.platformKeys.length)}
                </p>
                <ul className="mt-1 space-y-1">
                  {group.releases.map((release) => {
                    const label = publicationLabel(release.platform_key, release.publication_method, release.platform.label);
                    return <li key={release.id} className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
                      <PlatformLabel label={label} platformKey={release.platform_key} />
                      {release.status === "published"
                        ? <PublishedReleaseDetails entry={release} platformLabel={label} showStatus />
                        : <ScheduleReleaseStatus status={release.status} deferred={release.platform_deferred} />}
                    </li>;
                  })}
                </ul>
              </div>
            </div>
          </li>)}
        </ul> : <EmptyState compact className="mt-2 border-0 bg-transparent px-0 py-3"
          title="В этом слоте пока нет выпусков" />}
      </div>
    </Surface>
  </section>;
}

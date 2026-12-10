import { ArrowUpRight } from "lucide-react";
import { displayDate, httpsLinkSchema, type PublicationEntry } from "@/lib/publications";

export function PublishedReleaseDetails({ entry, platformLabel, showStatus = false }: {
  entry: PublicationEntry;
  platformLabel: string;
  showStatus?: boolean;
}) {
  const link = httpsLinkSchema.safeParse(entry.published_url);
  const publishedOn = entry.published_on;
  return <div className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
    <span className={showStatus ? "font-medium text-success" : undefined}>
      {showStatus && "Опубликовано"}
      {publishedOn && <time dateTime={publishedOn}>
        {showStatus ? " " : <span className="sr-only">Опубликовано </span>}
        {displayDate(publishedOn, { day: "numeric", month: "short", year: "numeric" })}
      </time>}
    </span>
    {link.success ? <a href={link.data} target="_blank" rel="noreferrer"
      aria-label={`Открыть публикацию · ${platformLabel}`}
      className="inline-flex min-h-8 items-center gap-0.5 rounded-control text-accent-foreground underline-offset-2 hover:underline">
      Открыть <ArrowUpRight size={13} aria-hidden="true" />
    </a> : <span>Без ссылки</span>}
  </div>;
}

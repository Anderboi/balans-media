import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { displayDate, httpsLinkSchema, type PublicationEntry } from "@/lib/publications";
import { publicationLabel } from "@/lib/publication-methods";
import { formats } from "@/lib/studio";

const shortDate = { day: "numeric", month: "short" } as const;

export function PublicationList({ entries, zone, date = false, links = false }: {
  entries: PublicationEntry[]; zone?: string; date?: boolean; links?: boolean;
}) {
  return (
    <ul className="publication-list">
      {entries.map((entry) => {
        const posted = httpsLinkSchema.safeParse(entry.published_url);
        const day = entry.published_on ?? entry.scheduled_on;
        return (
          <li key={entry.id}>
            <div>
              <Link className="publication-title" href={`/studio/${entry.item_id}`}>{entry.material.title}</Link>
              <p>{publicationLabel(entry.platform_key, entry.publication_method, entry.platform.label)} · {formats[entry.material.format]}
                {date && day && <> · <time dateTime={day}>{displayDate(day, { ...shortDate, year: links ? "numeric" : undefined })}</time></>}
                {!links && entry.scheduled_time && <> · {entry.scheduled_time.slice(0, 5)} {zone}</>}
              </p>
            </div>
            {links && posted.success && <a className="section-link" target="_blank" rel="noreferrer"
              href={posted.data}>Открыть пост <ArrowUpRight size={15} /></a>}
          </li>
        );
      })}
    </ul>
  );
}

export function ArchiveView({ entries, failed }: { entries: PublicationEntry[]; failed: boolean }) {
  return (
    <section className="work-section" aria-labelledby="archive-published">
      <div className="section-heading"><h2 id="archive-published">Опубликованные выпуски</h2></div>
      {failed ? <p className="studio-empty" role="alert">Не удалось загрузить архив. Обновите страницу.</p>
        : entries.length ? <PublicationList entries={entries} date links />
          : <p className="studio-empty">Здесь появятся выпуски, которые вы отметите опубликованными в Studio.</p>}
    </section>
  );
}

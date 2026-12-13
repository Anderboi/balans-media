import { z } from "zod";
import { calendarDate, httpsLinkSchema, type PublicationEntry } from "./publications.ts";
import { formats } from "./studio.ts";

export type ArchiveRow = PublicationEntry & { matched: boolean; excerpt: string; needsSource: boolean };
export type ArchiveResult = { entries: ArchiveRow[]; materials: number; releases: number };
export type ArchiveParams = Record<string, string | string[] | undefined>;
export const archivePageSize = 20;

export function archiveFilters(params: ArchiveParams) {
  const str = (key: string) => typeof params[key] === "string" ? params[key].trim() : "";
  const format = str("format");
  const link = str("link");
  return {
    q: str("q").slice(0, 160),
    platform: /^[a-z][a-z0-9_]{0,47}$/.test(str("platform")) ? str("platform") : "",
    format: Object.hasOwn(formats, format) ? format : "",
    from: calendarDate.safeParse(str("from")).data ?? "",
    to: calendarDate.safeParse(str("to")).data ?? "",
    link: link === "yes" || link === "no" ? link : "",
    page: z.coerce.number().int().min(1).max(1000000).catch(1).parse(str("page")),
  };
}
export type ArchiveFilters = ReturnType<typeof archiveFilters>;

export function archiveRequest(filters: ArchiveFilters) {
  return {
    terms: filters.q.toLowerCase().replaceAll("ё", "е").split(/\s+/).filter(Boolean),
    channel: filters.platform, kind: filters.format, since_day: filters.from || null,
    until_day: filters.to || null, link_filter: filters.link, page_index: filters.page - 1,
  };
}

export function archiveHref(filters: ArchiveFilters, page: number) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries({ ...filters, page })) {
    if (value && !(key === "page" && value === 1)) params.set(key, String(value));
  }
  return "/archive" + (params.size ? "?" + params.toString() : "");
}

export function groupArchive(entries: ArchiveRow[]) {
  const groups = new Map<string, ArchiveRow[]>();
  for (const row of entries) {
    const group = groups.get(row.item_id);
    if (group) group.push(row);
    else groups.set(row.item_id, [row]);
  }
  return [...groups.values()].map((history) => ({ history, matches: history.filter((row) => row.matched) }))
    .filter(({ matches }) => matches.length > 0);
}

export const archiveCopy = z.strictObject({
  source: z.uuid(), title: z.string().trim().min(1).max(160),
  platforms: z.array(z.string().regex(/^[a-z][a-z0-9_]{0,47}$/)).max(100)
    .refine((keys) => new Set(keys).size === keys.length),
  carouselUrl: httpsLinkSchema.nullable(),
});

export const archiveCorrection = z.strictObject({
  id: z.uuid(), revision: z.number().int().nonnegative().max(2147483646),
  date: calendarDate, url: httpsLinkSchema.nullable(),
});

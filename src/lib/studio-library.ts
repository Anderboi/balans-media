import { publicationLabel } from "./publication-methods.ts";
import type { PublicationEntry } from "./publications.ts";
import type { StudioItemSummary } from "./studio.ts";

export type StudioRelease = Pick<PublicationEntry,
  "status" | "published_on" | "scheduled_on" | "scheduled_time" | "platform_deferred" | "platform_key" | "publication_method" | "platform">;

type ScheduleLine = { date: string; time: string; platforms: string[]; deferred?: string[] };

export function publicationProgress(releases: StudioRelease[]) {
  const slots = new Map<string, ScheduleLine>();
  let published = 0;
  let lastPublished: string | null = null;
  for (const release of releases) {
    if (release.status === "scheduled" && release.scheduled_on) {
      const date = release.scheduled_on;
      const time = release.scheduled_time?.slice(0, 5) ?? "";
      const key = date + "T" + time;
      const slot: ScheduleLine = slots.get(key) ?? { date, time, platforms: [] };
      const label = publicationLabel(release.platform_key, release.publication_method, release.platform.label);
      if (!slot.platforms.includes(label)) slot.platforms.push(label);
      if (release.platform_deferred) (slot.deferred ??= []).push(label);
      slots.set(key, slot);
    }
    if (release.status !== "published") continue;
    published++;
    if (release.published_on && (!lastPublished || release.published_on > lastPublished)) {
      lastPublished = release.published_on;
    }
  }
  const schedule = [...slots.values()].sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time));
  const reserved = releases.some((row) => row.status === "reserve");
  const usedPlatforms = [...new Set(releases.map((row) => row.platform_key))];
  const history = releases.filter(row => row.status !== "scheduled").map(row => ({
    label: publicationLabel(row.platform_key, row.publication_method, row.platform.label),
    status: row.status,
    date: row.published_on,
  }));
  return { history, published, total: releases.length, lastPublished, schedule, reserved, usedPlatforms };
}

export type LibraryItem = StudioItemSummary & ReturnType<typeof publicationProgress> & { updated_at?: string };

export function readyLists(ready: LibraryItem[]) {
  return {
    all: ready,
    scheduled: ready.filter((item) => item.schedule.length > 0),
    undated: ready.filter((item) => item.schedule.length === 0),
  };
}

export function groupLibraryItems(items: LibraryItem[]) {
  const groups = { draft: [] as LibraryItem[], ready: [] as LibraryItem[], published: [] as LibraryItem[] };
  for (const item of items) {
    groups[libraryStatus(item)].push(item);
  }
  groups.published.sort((a, b) => (b.lastPublished ?? "").localeCompare(a.lastPublished ?? ""));
  return groups;
}

export function libraryStatus(item: LibraryItem) {
  return item.total > 0 && item.published === item.total ? "published" : item.status;
}

export type LibraryFilters = {
  format: string;
  packageId: string;
  plan: "all" | "scheduled" | "undated" | "deferred" | "reserve" | "partial";
  order: "recent" | "oldest" | "title";
};

export const defaultFilters: LibraryFilters = { format: "", packageId: "", plan: "all", order: "recent" };

const normalize = (value: string) => value.toLowerCase().replaceAll("ё", "е").trim();

export function libraryResults(items: LibraryItem[], search: string, filters: LibraryFilters) {
  const query = normalize(search);
  const { format, packageId, plan, order } = filters;
  const all = items.filter(item => {
    if (format && item.format !== format) return false;
    if (packageId && item.package_id !== packageId) return false;
    if (query && !normalize(item.title).includes(query)) return false;
    switch (plan) {
      case "deferred": return item.schedule.some(slot => slot.deferred?.length);
      case "scheduled": return libraryStatus(item) === "ready" && item.schedule.length > 0;
      case "undated": return libraryStatus(item) === "ready" && !item.schedule.length;
      case "reserve": return item.reserved;
      case "partial": return item.published > 0 && item.published < item.total;
      default: return true;
    }
  });
  const byTitle = new Intl.Collator("ru", { numeric: true });
  const compare = (a: LibraryItem, b: LibraryItem) => {
    if (order !== "title") {
      const diff = Date.parse(b.updated_at ?? "") - Date.parse(a.updated_at ?? "");
      if (diff) return order === "recent" ? diff : -diff;
    }
    return byTitle.compare(a.title, b.title);
  };
  all.sort(compare);
  const groups = groupLibraryItems(all);
  // Keep the existing newest-publication ordering in the archive tab.
  if (order !== "recent") groups.published.sort(compare);
  return { all, ...groups };
}

import { publicationLabel } from "./publication-methods.ts";
import type { PublicationEntry } from "./publications.ts";
import type { StudioItemSummary } from "./studio.ts";

export type StudioRelease = Pick<PublicationEntry,
  "status" | "published_on" | "scheduled_on" | "scheduled_time" | "platform_key" | "publication_method" | "platform">;

type ScheduleLine = { date: string; time: string; platforms: string[] };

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
      slots.set(key, slot);
    }
    if (release.status !== "published") continue;
    published++;
    if (release.published_on && (!lastPublished || release.published_on > lastPublished)) {
      lastPublished = release.published_on;
    }
  }
  const schedule = [...slots.values()].sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time));
  return { published, total: releases.length, lastPublished, schedule };
}

export type LibraryItem = StudioItemSummary & ReturnType<typeof publicationProgress>;

export function groupLibraryItems(items: LibraryItem[]) {
  const groups = { draft: [] as LibraryItem[], ready: [] as LibraryItem[], published: [] as LibraryItem[] };
  for (const item of items) {
    const complete = item.total > 0 && item.published === item.total;
    groups[complete ? "published" : item.status].push(item);
  }
  groups.published.sort((a, b) => (b.lastPublished ?? "").localeCompare(a.lastPublished ?? ""));
  return groups;
}

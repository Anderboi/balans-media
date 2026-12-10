import type { PublicationEntry } from "../../lib/publications.ts";
import { publicationMethodCategory } from "../../lib/publication-methods.ts";
import type { ScheduleSlot } from "../../lib/schedule-template.ts";
import type { Format } from "../../lib/studio.ts";
import { contentCategoryMeta, type ContentCategory } from "../ui/content-type.ts";

/**
 * Visual category for a schedule slot or a publication inside it.
 *
 * Stories are deliberately not inferred: the schedule model has no reliable
 * marker that distinguishes Instagram Stories from a regular Instagram post,
 * and guessing from a free-form title is forbidden. Such slots stay neutral.
 */
export function scheduleContentCategory(
  format: Format,
  platforms: readonly string[],
): ContentCategory | null {
  switch (format) {
    case "video": return "video";
    case "article": return "article";
    case "carousel": return "carousel";
    case "post":
      if (platforms.length !== 1) return null;
      if (platforms[0] === "telegram") return "telegram";
      if (platforms[0] === "threads") return "threads";
      return null;
  }
}

export type ScheduleCategoryBadge = {
  label: string | undefined;
  show: boolean;
};

/** Category of a release: the explicit publication method wins over format heuristics. */
export function scheduleEntryCategory(entry: PublicationEntry): ContentCategory | null {
  if (entry.publication_method) {
    return (publicationMethodCategory(entry.platform_key, entry.publication_method) as ContentCategory | null) ?? null;
  }
  return scheduleContentCategory(entry.material.format, [entry.platform_key]);
}

/**
 * Category of a material group. One method gives a precise category (Stories,
 * Telegram). Mixed methods of one material fall back to the source format so
 * the icon and frame stay stable while the releases keep their own statuses.
 */
export function scheduleGroupCategory(group: {
  format: Format;
  platformKeys: readonly string[];
  releases: readonly PublicationEntry[];
}): ContentCategory | null {
  const categories = [...new Set(group.releases.map((entry) => scheduleEntryCategory(entry)))];
  if (categories.length === 1) return categories[0];
  return scheduleContentCategory(group.format, group.platformKeys);
}

/** Category of a slot target list. Mixed or unspecified targets fall back to the format. */
export function scheduleSlotCategory(slot: ScheduleSlot): ContentCategory | null {
  const explicit = (slot.targets ?? [])
    .map((target) => target.method ? publicationMethodCategory(target.platformKey, target.method) : null)
    .filter((category): category is ContentCategory => category !== null);
  const unique = [...new Set(explicit)];
  if (unique.length === 1) return unique[0];
  if (unique.length > 1) return null;
  return scheduleContentCategory(slot.format, slot.platforms);
}

export function scheduleCategoryBadge(
  slotTitle: string,
  format: Format,
  category: ContentCategory | null,
  formatLabel: string,
): ScheduleCategoryBadge {
  const label = format === "post" ? "Пост" : category ? undefined : formatLabel;
  const resolved = label ?? (category ? contentCategoryMeta[category].label : formatLabel);
  return { label, show: resolved.trim().toLowerCase() !== slotTitle.trim().toLowerCase() };
}

import { shiftDate, type PublicationEntry } from "./publications.ts";
import { groupTargetOptions } from "./schedule-grouping.ts";
import { slotTargets, type ScheduleSlot } from "./schedule-template.ts";
import type { Platform, StudioItemSummary } from "./studio.ts";
import { offered } from "./workspace-settings.ts";

export function studioSlots(item: StudioItemSummary, releases: PublicationEntry[], entries: PublicationEntry[],
  platforms: Platform[], slots: ScheduleSlot[], week: string, today: string) {
  const reserve = releases.filter((row) => row.status === "reserve");
  return slots.flatMap((slot) => {
    const date = shiftDate(week, slot.day);
    if (date < today || slot.format !== item.format) return [];
    // Existing reserve takes priority. Only propose new releases for unused platforms.
    const candidates = reserve.length ? reserve : slotTargets(slot).flatMap<PublicationEntry>(({ platformKey, method }) => {
      const platform = platforms.find((p) => p.key === platformKey);
      if (!platform || !offered(platform, item.format) || releases.some((row) => row.platform_key === platformKey)) return [];
      return [{
        id: "new-" + platformKey, item_id: item.id, revision: 0, status: "reserve",
        platform_key: platformKey, platform: { label: platform.label }, publication_method: method,
        material: { title: item.title, format: item.format }, scheduled_on: null, published_on: null, published_url: null,
      }];
    });
    return groupTargetOptions({ targets: [{ slot, date }], releases: candidates,
      selectedIds: candidates.map((row) => row.id), today, entries });
  }).sort((a, b) => a.target.date.localeCompare(b.target.date) || a.target.slot.time.localeCompare(b.target.slot.time));
}

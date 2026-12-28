import { calendarDate, shiftDate, weekStart, type PublicationEntry } from "./publications.ts";
import { slotCompletion } from "./schedule-completion.ts";
import { slotId, type ScheduleSlot } from "./schedule-template.ts";
import { formats, type Platform } from "./studio.ts";

export type ScheduleFilters = { platform: string; format: string };
export const allReleases: ScheduleFilters = { platform: "", format: "" };

export function scheduleFilters(platforms: Platform[], platform?: string, format?: string): ScheduleFilters {
  return { platform: platforms.find(({ key }) => key === platform)?.key ?? "",
    format: typeof format === "string" && Object.hasOwn(formats, format) ? format : "" };
}

export function scheduleHref(view: "month" | "week", date: string, filters: ScheduleFilters) {
  const query = new URLSearchParams({ [view]: date });
  if (filters.platform) query.set("platform", filters.platform);
  if (filters.format) query.set("format", filters.format);
  return "/schedule?" + query;
}

export function scheduleSlotHref(date: string, slot: string) {
  const query = new URLSearchParams({ week: date, slot });
  return `/schedule?${query}#schedule-slot-${slot}`;
}

export function linkedScheduleTarget(date: string | undefined, slot: string | undefined, start: string, slots: ScheduleSlot[]) {
  const day = calendarDate.safeParse(date).data;
  const key = slotId.safeParse(slot).data;
  if (!day || !key || weekStart(day) !== start) return undefined;
  return slots.some((candidate) => candidate.id === key && shiftDate(start, candidate.day) === day)
    ? { date: day, slotId: key }
    : undefined;
}

export function matchesRelease(entry: PublicationEntry, filters: ScheduleFilters) {
  return (!filters.platform || entry.platform_key === filters.platform)
    && (!filters.format || entry.material.format === filters.format);
}

export function filteredSlots(slots: ScheduleSlot[], { format, platform }: ScheduleFilters) {
  const visible = format ? slots.filter((slot) => slot.format === format) : slots;
  if (!platform) return visible;
  return visible.filter((slot) => slot.platforms.includes(platform)).map((slot) => ({
    ...slot, platforms: [platform], targets: slot.targets?.filter((target) => target.platformKey === platform),
  }));
}

export function monthRange(input: string, today: string) {
  const date = calendarDate.safeParse(/^\d{4}-\d{2}$/.test(input) ? input + "-01" : input).data ?? today;
  const start = date.slice(0, 7) + "-01";
  const next = shiftDate(start, 31).slice(0, 7) + "-01";
  const end = start === next ? "9999-12-31" : shiftDate(next, -1);
  const weeks = Array.from({ length: 6 }, (_, i) => shiftDate(weekStart(start), i * 7))
    .filter((week, i, all) => week <= end && all.indexOf(week) === i);
  return { start, end, weeks, previous: shiftDate(start, -1).slice(0, 7) + "-01", next,
    selected: input.length === 7 && today >= start && today <= end ? today : date };
}

export type MonthRange = ReturnType<typeof monthRange>;

export function monthDays(range: MonthRange, templates: ScheduleSlot[][], entries: PublicationEntry[], filters: ScheduleFilters) {
  const slots = templates.map((template) => filteredSlots(template, filters));
  return Array.from({ length: Number(range.end.slice(-2)) }, (_, index) => {
    const date = shiftDate(range.start, index);
    const dayEntries = entries.filter((entry) => entry.status !== "reserve" && (entry.scheduled_on ?? entry.published_on) === date);
    const week = weekStart(date);
    const targets = (slots[range.weeks.indexOf(week)] ?? []).filter((slot) => shiftDate(week, slot.day) === date)
      .sort((a, b) => a.time.localeCompare(b.time) || a.id.localeCompare(b.id))
      .map((slot) => ({ slot, completion: slotCompletion(slot, date, dayEntries) }));
    const releases = dayEntries.filter((entry) => matchesRelease(entry, filters))
      .sort((a, b) => (a.scheduled_time ?? "24:00").localeCompare(b.scheduled_time ?? "24:00")
        || a.material.title.localeCompare(b.material.title, "ru"));
    return { date, targets, releases,
      free: targets.reduce((sum, { completion }) => sum + completion.freePlatforms.length, 0),
      blocked: targets.reduce((sum, { completion }) => sum + completion.blockedPlatforms.length, 0) };
  });
}

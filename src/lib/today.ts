import { publicationLabel } from "./publication-methods.ts";
import { shiftDate, weekStart, type PublicationEntry } from "./publications.ts";
import { planScheduleAutofill } from "./schedule-autofill.ts";
import { slotCompletion } from "./schedule-completion.ts";
import { slotTargetFor, type ScheduleSlot } from "./schedule-template.ts";
import type { Platform } from "./studio.ts";

export const forecastDays = 14;

export function forecastWeeks(today: string) {
  const first = weekStart(today);
  const end = shiftDate(today, forecastDays - 1);
  return [first, shiftDate(first, 7), shiftDate(first, 14)].filter((date) => date <= end);
}

type Need = {
  date: string; slot: string; title: string; time: string;
  platform: string; label: string; reason: "draft" | "blocked" | "reserve" | "empty";
  material?: string;
};

/** Only releases from one material and slot can be confirmed together. */
export function agendaGroups(entries: PublicationEntry[]) {
  const groups = new Map<string, PublicationEntry[]>();
  for (const entry of entries) {
    const key = JSON.stringify([entry.item_id, entry.scheduled_on, entry.schedule_slot, entry.scheduled_time]);
    const group = groups.get(key);
    if (group) group.push(entry);
    else groups.set(key, [entry]);
  }
  return [...groups.values()];
}

function forecast(today: string, entries: PublicationEntry[], templates: ScheduleSlot[][], platforms: Platform[]) {
  const weeks = forecastWeeks(today);
  const end = shiftDate(today, forecastDays - 1);
  const slots = weeks.map((week, i) => templates[i].filter((slot) => {
    const date = shiftDate(week, slot.day);
    return date >= today && date <= end;
  }).sort((a, b) => a.day - b.day || a.time.localeCompare(b.time) || a.id.localeCompare(b.id)));
  // Run one matching pass for the whole window so no reserve release counts twice.
  const plan = planScheduleAutofill(weeks[0], today, slots[0], entries, false, slots.slice(1));
  const suggestions = new Map(plan.positions.map((position) => [position.id, position.suggestedId]));
  const titles = new Map(plan.releases.map((release) => [release.id, release.title]));
  const labels = new Map(platforms.map(({ key, label }) => [key, label]));
  const needs: Need[] = [];
  const days = Array.from({ length: forecastDays }, (_, index) => {
    const date = shiftDate(today, index);
    const week = weeks.indexOf(weekStart(date));
    const targets = slots[week].filter((slot) => shiftDate(weeks[week], slot.day) === date);
    let missing = 0;
    let available = 0;
    for (const slot of targets) {
      const occupied = slotCompletion(slot, date, entries);
      for (const platform of slot.platforms) {
        const current = occupied.entries.find((entry) => entry.platform_key === platform);
        if (current && (current.status === "published" || current.material.status === "ready")) continue;
        const suggested = suggestions.get(`${date}:${slot.id}:${platform}`);
        const reason = current ? "draft" : occupied.blockedPlatforms.includes(platform) ? "blocked" : suggested ? "reserve" : "empty";
        if (reason === "reserve") available++;
        else missing++;
        needs.push({ date, slot: slot.id, title: slot.title, time: slot.time, platform, reason,
          label: publicationLabel(platform, slotTargetFor(slot, platform)?.method, labels.get(platform) ?? platform),
          material: current?.material.title ?? (suggested ? titles.get(suggested) : undefined) });
      }
    }
    return { date, slots: targets.length, missing, available };
  });
  const gap = days.findIndex((day) => day.missing > 0);
  return { days, needs, covered: !days.some((day) => day.slots) ? null : gap < 0 ? days.length : gap };
}

export function buildToday(today: string, entries: PublicationEntry[], templates: ScheduleSlot[][] | null, platforms: Platform[], timeZone = "Europe/Moscow") {
  const scheduled = entries.filter((entry) => entry.status === "scheduled" && entry.scheduled_on)
    .sort((a, b) => a.scheduled_on!.localeCompare(b.scheduled_on!) ||
      (a.scheduled_time ?? "24:00").localeCompare(b.scheduled_time ?? "24:00") ||
      a.material.title.localeCompare(b.material.title, "ru") || a.id.localeCompare(b.id));
  const reserve = entries.filter((entry) => entry.status === "reserve");
  const missed = scheduled.filter((entry) => entry.scheduled_on! < today);
  return {
    date: today, timeZone, today: scheduled.filter((entry) => entry.scheduled_on === today),
    published: entries.filter((entry) => entry.status === "published" && entry.published_on === today),
    upcoming: scheduled.filter((entry) => entry.scheduled_on! > today).slice(0, 5),
    missed: missed.slice(-3).reverse(), missedCount: missed.length,
    reserve: reserve.length, ready: reserve.filter((entry) => entry.material.status === "ready" && !entry.is_pinned).length,
    forecast: templates ? forecast(today, entries, templates, platforms) : null,
  };
}

export type TodayData = ReturnType<typeof buildToday>;

import assert from "node:assert/strict";
import test from "node:test";
import { allReleases, filteredSlots, linkedScheduleTarget, monthDays, monthRange, scheduleFilters, scheduleHref, scheduleSlotHref } from "../src/lib/schedule-month.ts";
import type { PublicationEntry } from "../src/lib/publications.ts";
import type { ScheduleSlot } from "../src/lib/schedule-template.ts";

const date = "2026-12-14";
const slot: ScheduleSlot = {
  id: "video", title: "Интерьер", day: 0, time: "19:00", format: "video", description: "",
  platforms: ["vk", "instagram"], targets: [{ platformKey: "vk", method: "clips" }, { platformKey: "instagram", method: "reels" }],
};
const entry: PublicationEntry = {
  id: "a", item_id: "m", status: "scheduled", revision: 1, scheduled_on: date, published_on: null,
  schedule_slot: slot.id, published_url: null, platform_key: "vk", publication_method: "clips",
  platform: { label: "VK" }, material: { title: "Свет", format: "video", status: "ready" },
};
const filters = { platform: "vk", format: "video" };

test("ссылка открывает конкретный слот только в его день и неделю", () => {
  assert.equal(scheduleSlotHref(date, slot.id), "/schedule?week=2026-12-14&slot=video#schedule-slot-video");
  assert.deepEqual(linkedScheduleTarget(date, slot.id, date, [slot]), { date, slotId: slot.id });
  assert.equal(linkedScheduleTarget("2026-12-15", slot.id, date, [slot]), undefined);
  assert.equal(linkedScheduleTarget(date, slot.id, "2026-12-07", [slot]), undefined);
  assert.equal(linkedScheduleTarget(date, slot.id, date, []), undefined);
  assert.equal(linkedScheduleTarget(date, "bad/id", date, [slot]), undefined);
});

test("month navigation includes partial weeks, leap day, year rollover and six-week months", () => {
  const range = monthRange("2024-02", date);
  assert.equal(range.end, "2024-02-29");
  assert.equal(range.weeks[0], "2024-01-29");
  assert.equal(range.weeks.at(-1), "2024-02-26");
  assert.equal(monthRange("2026-08", date).weeks.length, 6);
  assert.equal(monthRange("2026-12", date).next, "2027-01-01");
  assert.equal(monthRange("2027-01", date).previous, "2026-12-01");
  assert.equal(monthRange("2026-12", date).selected, date);
  assert.equal(monthRange("2026-02-30", date).selected, date);
});

test("month applies each week's template, includes outside releases and ignores reserve", () => {
  const range = monthRange(date, date);
  const templates = range.weeks.map((week) => week < date ? [] : [slot]);
  const days = monthDays(range, templates, [entry, { ...entry, id: "b", status: "reserve" },
    { ...entry, id: "c", status: "published", scheduled_on: null, schedule_slot: null, published_on: date }], allReleases);
  assert.equal(days.length, 31);
  assert.equal(days[6].targets.length, 0);
  assert.equal(days[13].free, 1);
  assert.equal(days[13].releases.length, 2);
  assert.equal(days[20].free, 2);
});

test("filtering preserves method requirements, collisions and the original template", () => {
  const range = monthRange(date, date);
  const incompatible = { ...entry, material: { ...entry.material, format: "post" as const } };
  const day = monthDays(range, range.weeks.map(() => [slot]), [incompatible], filters)[13];
  assert.equal(day.releases.length, 0);
  assert.equal(day.blocked, 1);
  assert.equal(day.free, 0);
  assert.deepEqual(filteredSlots([slot], filters)[0].targets, [slot.targets![0]]);
  assert.deepEqual(slot.platforms, ["vk", "instagram"]);
  assert.equal(filteredSlots([slot], { ...filters, format: "article" }).length, 0);
  assert.deepEqual(scheduleFilters([], "not-a-platform", "constructor"), allReleases);
  assert.equal(scheduleHref("week", date, filters), "/schedule?week=2026-12-14&platform=vk&format=video");
});

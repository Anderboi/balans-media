import assert from "node:assert/strict";
import test from "node:test";
import type { PublicationEntry } from "../src/lib/publications.ts";
import { defaultSchedule } from "../src/lib/schedule-template.ts";
import { studioSlots } from "../src/lib/studio-planning.ts";
import { publicationProgress, readyLists } from "../src/lib/studio-library.ts";

const week = "2026-12-14";
const item = { id: "video", title: "Тест", revision: 0, package_id: null, format: "video", status: "ready" } as const;
const platforms = [{ key: "instagram", label: "Instagram" }, { key: "vk", label: "VK" }];
const release: PublicationEntry = {
  id: "vk-release", item_id: item.id, platform_key: "vk", platform: platforms[1], material: item, revision: 5,
  status: "reserve", publication_method: "clips", scheduled_on: null, published_on: null, published_url: null,
};
const slot = { ...defaultSchedule[0], targets: [
  { platformKey: "instagram", method: "reels" as const }, { platformKey: "vk", method: "clips" as const },
] };
const assigned = { ...release, id: "scheduled-vk", status: "scheduled" as const, scheduled_on: week, schedule_slot: slot.id };

test("фильтры делят готовые материалы по наличию назначенной даты", () => {
  const undated = { ...item, ...publicationProgress([]) };
  const reserve = { ...item, ...publicationProgress([release]) };
  const partial = { ...item, ...publicationProgress([assigned, { ...release, status: "published" }]) };
  const all = [undated, reserve, partial];
  assert.deepEqual(readyLists(all), { all, scheduled: [partial], undated: [undated, reserve] });
});

test("назначение из Studio сохраняет идентификатор и версию выпуска из резерва", () => {
  const [option] = studioSlots(item, [release], [], platforms, [slot], week, week);
  assert.deepEqual(option.assignment.assignable, [release]);
  assert.equal(studioSlots(item, [release], [assigned], platforms, [slot], week, week).length, 0);
  assert.equal(studioSlots(item, [release], [], platforms, [slot], week, "2026-12-15").length, 0);
});

test("новые выпуски доступны только на свободных, включённых и ещё не использованных площадках", () => {
  const [option] = studioSlots(item, [], [assigned], platforms, [slot], week, week);
  assert.deepEqual(option.assignment.assignable.map((row) => row.publication_method), ["reels"]);
  const hidden = { ...platforms[0], channel: { hidden: [], enabled: false, account: "" } };
  assert.equal(studioSlots(item, [assigned], [], [hidden, platforms[1]], [slot], week, week).length, 0);
  assert.equal(studioSlots(item, [], [], platforms, [defaultSchedule[1]], week, week).length, 0);
});

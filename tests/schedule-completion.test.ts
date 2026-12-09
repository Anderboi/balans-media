import assert from "node:assert/strict";
import test from "node:test";
import {
  dayCompletion, dayVisualState, filterCounts, filterTargets, slotCompletion, weekCompletion,
  type ScheduleTarget,
} from "../src/lib/schedule-completion.ts";
import type { PublicationEntry } from "../src/lib/publications.ts";
import type { ScheduleSlot } from "../src/lib/schedule-template.ts";

const monday = "2026-12-07";
const tuesday = "2026-12-08";
const wednesday = "2026-12-09";
const thursday = "2026-12-10";
const friday = "2026-12-11";
const today = wednesday;

function makeSlot(overrides: Partial<ScheduleSlot> & Pick<ScheduleSlot, "id" | "day" | "format" | "platforms">): ScheduleSlot {
  return { title: "Слот", description: "", time: "12:00", ...overrides };
}

function makeEntry(
  id: string,
  date: string,
  slot: string,
  platform: string,
  format: PublicationEntry["material"]["format"],
  status: PublicationEntry["status"] = "scheduled",
): PublicationEntry {
  return {
    id, item_id: `item-${id}`, platform_key: platform, revision: 0, status,
    scheduled_on: status === "scheduled" ? date : null, published_on: null, published_url: null,
    schedule_slot: status === "scheduled" ? slot : null, scheduled_time: "12:00",
    material: { title: `Материал ${id}`, format }, platform: { label: platform },
  };
}

const videoSlot = makeSlot({ id: "mon-video", day: 0, format: "video", platforms: ["instagram", "vk"], title: "Видео" });
const threadsSlot = makeSlot({ id: "mon-threads", day: 0, format: "post", platforms: ["threads"], title: "Threads" });
const tuesdayVideo = makeSlot({ id: "tue-video", day: 1, format: "video", platforms: ["instagram", "vk"], title: "Видео" });
const wedSlot = makeSlot({ id: "wed-threads", day: 2, format: "post", platforms: ["threads"], title: "Threads" });
const articleSlot = makeSlot({ id: "thu-article", day: 3, format: "article", platforms: ["dzen"], title: "Статья" });
const thuPost = makeSlot({ id: "thu-post", day: 3, format: "post", platforms: ["telegram", "vk"], title: "Пост" });
const fridayPost = makeSlot({ id: "fri-post", day: 4, format: "post", platforms: ["telegram"], title: "Пост" });

const fullVideo = [makeEntry("ig", monday, videoSlot.id, "instagram", "video"), makeEntry("vk", monday, videoSlot.id, "vk", "video")];

test("empty slot is not complete and keeps every platform free", () => {
  const completion = slotCompletion(videoSlot, monday, []);
  assert.equal(completion.totalPlatforms, 2);
  assert.deepEqual(completion.assignedPlatforms, []);
  assert.deepEqual(completion.freePlatforms, ["instagram", "vk"]);
  assert.equal(completion.complete, false);
  assert.equal(completion.partial, false);
});

test("partially filled slot counts only assigned platforms", () => {
  const completion = slotCompletion(videoSlot, monday, [makeEntry("ig", monday, videoSlot.id, "instagram", "video")]);
  assert.deepEqual(completion.assignedPlatforms, ["instagram"]);
  assert.deepEqual(completion.freePlatforms, ["vk"]);
  assert.equal(completion.complete, false);
  assert.equal(completion.partial, true);
});

test("fully filled slot requires every template platform", () => {
  const completion = slotCompletion(videoSlot, monday, fullVideo);
  assert.deepEqual(completion.assignedPlatforms, ["instagram", "vk"]);
  assert.deepEqual(completion.freePlatforms, []);
  assert.equal(completion.complete, true);
  assert.equal(completion.partial, false);
});

test("repeated entries for one platform do not fill the slot twice", () => {
  const repeated = [makeEntry("ig-1", monday, videoSlot.id, "instagram", "video"), makeEntry("ig-2", monday, videoSlot.id, "instagram", "video")];
  const completion = slotCompletion(videoSlot, monday, repeated);
  assert.deepEqual(completion.assignedPlatforms, ["instagram"]);
  assert.deepEqual(completion.freePlatforms, ["vk"]);
  assert.equal(completion.complete, false);
  assert.equal(completion.partial, true);
});

test("a day without slots is not complete", () => {
  const completion = dayCompletion([], []);
  assert.equal(completion.totalSlots, 0);
  assert.equal(completion.noSlots, true);
  assert.equal(completion.complete, false);
  assert.equal(completion.needSlots, 0);
  const visual = dayVisualState(completion, false, false);
  assert.equal(visual.status, "none");
  assert.equal(visual.tone, "neutral");
  assert.equal(visual.label, "Без публикаций");
});

test("partially filled day counts complete slots, not individual publications", () => {
  const completion = dayCompletion([
    { slot: videoSlot, date: monday },
    { slot: threadsSlot, date: monday },
  ], fullVideo);
  assert.equal(completion.totalSlots, 2);
  assert.equal(completion.assignedSlots, 1);
  assert.equal(completion.needSlots, 1);
  assert.equal(completion.complete, false);
  const visual = dayVisualState(completion, false, false);
  assert.equal(visual.status, "partial");
  assert.equal(visual.warning, true);
  assert.equal(visual.label, "1 из 2 назначено");
});

test("a day with only a partially filled slot still reports progress", () => {
  const completion = dayCompletion([
    { slot: videoSlot, date: monday },
    { slot: threadsSlot, date: monday },
  ], [makeEntry("ig-partial", monday, videoSlot.id, "instagram", "video")]);
  assert.equal(completion.assignedSlots, 0);
  assert.equal(completion.partialSlots, 1);
  assert.equal(completion.progressSlots, 1);
  const visual = dayVisualState(completion, false, false);
  assert.equal(visual.status, "partial");
  assert.equal(visual.warning, true);
  assert.equal(visual.label, "1 из 2 назначено");
});

test("fully filled day is complete", () => {
  const completion = dayCompletion([
    { slot: videoSlot, date: monday },
    { slot: threadsSlot, date: monday },
  ], [...fullVideo, makeEntry("threads", monday, threadsSlot.id, "threads", "post")]);
  assert.equal(completion.assignedSlots, 2);
  assert.equal(completion.needSlots, 0);
  assert.equal(completion.complete, true);
});

test("current day keeps the accent tone when partially filled", () => {
  const completion = dayCompletion([
    { slot: videoSlot, date: monday },
    { slot: threadsSlot, date: monday },
  ], [makeEntry("ig-partial", monday, videoSlot.id, "instagram", "video")]);
  const visual = dayVisualState(completion, true, false);
  assert.equal(visual.tone, "accent");
  assert.equal(visual.status, "partial");
  assert.equal(visual.warning, true);
});

test("current day without slots keeps the accent tone but not success", () => {
  const completion = dayCompletion([], []);
  const visual = dayVisualState(completion, true, false);
  assert.equal(visual.tone, "accent");
  assert.equal(visual.status, "none");
  assert.equal(visual.label, "Без публикаций");
});

test("current fully filled day keeps the accent calendar tone", () => {
  const completion = dayCompletion([{ slot: videoSlot, date: monday }], fullVideo);
  const visual = dayVisualState(completion, true, false);
  assert.equal(visual.status, "complete");
  assert.equal(visual.tone, "accent");
  assert.equal(visual.label, "Заполнен");
  const other = dayVisualState(completion, false, false);
  assert.equal(other.tone, "success");
});

test("materials outside the slot rules never count toward completion", () => {
  const outsideFormat = makeEntry("outside-format", monday, videoSlot.id, "instagram", "article");
  const outsidePlatform = makeEntry("outside-platform", monday, videoSlot.id, "telegram", "video");
  const completion = slotCompletion(videoSlot, monday, [outsideFormat, outsidePlatform]);
  assert.deepEqual(completion.entries, []);
  assert.deepEqual(completion.assignedPlatforms, []);
  assert.equal(completion.complete, false);
});

test("week completion is based on fully filled slots", () => {
  const targets: ScheduleTarget[] = [
    { slot: videoSlot, date: monday },
    { slot: threadsSlot, date: monday },
    { slot: tuesdayVideo, date: tuesday },
    { slot: articleSlot, date: thursday },
  ];
  const completion = weekCompletion(targets, [
    ...fullVideo,
    makeEntry("threads", monday, threadsSlot.id, "threads", "post"),
    makeEntry("ig-partial", tuesday, tuesdayVideo.id, "instagram", "video"),
  ]);
  assert.equal(completion.totalSlots, 4);
  assert.equal(completion.assignedSlots, 2);
  assert.equal(completion.partialSlots, 1);
  assert.equal(completion.needSlots, 2);
  assert.equal(completion.percent, 50);
  assert.equal(completion.hasSlots, true);
});

test("empty week does not divide by zero or report 100 percent", () => {
  const completion = weekCompletion([], []);
  assert.equal(completion.totalSlots, 0);
  assert.equal(completion.percent, 0);
  assert.equal(completion.hasSlots, false);
});

test("filters count only full, future-free and past-free slots respectively", () => {
  const targets: ScheduleTarget[] = [
    { slot: videoSlot, date: monday },
    { slot: tuesdayVideo, date: tuesday },
    { slot: wedSlot, date: wednesday },
    { slot: articleSlot, date: thursday },
    { slot: fridayPost, date: friday },
  ];
  const entries = [
    ...fullVideo,
    makeEntry("tue-partial", tuesday, tuesdayVideo.id, "instagram", "video"),
    makeEntry("fri", friday, fridayPost.id, "telegram", "post"),
  ];
  const counts = filterCounts(targets, entries, today);
  assert.deepEqual(counts, { all: 5, need: 2, assigned: 2 });
  assert.deepEqual(filterTargets(targets, entries, "need", today).map(({ date }) => date), [wednesday, thursday]);
  assert.deepEqual(filterTargets(targets, entries, "assigned", today).map(({ date }) => date), [monday, friday]);
  assert.equal(filterTargets(targets, entries, "all", today).length, 5);
});

test("past days are historical and do not ask to assign", () => {
  const completion = dayCompletion([{ slot: videoSlot, date: monday }, { slot: threadsSlot, date: monday }], fullVideo);
  const visual = dayVisualState(completion, false, true);
  assert.equal(visual.status, "past");
  assert.equal(visual.tone, "neutral");
  assert.equal(visual.warning, false);
  assert.equal(visual.label, "1 из 2 назначено");
});

test("a day with no assignments but future slots asks to assign", () => {
  const completion = dayCompletion([{ slot: articleSlot, date: thursday }, { slot: thuPost, date: thursday }], []);
  const visual = dayVisualState(completion, false, false);
  assert.equal(visual.status, "need");
  assert.equal(visual.label, "Нужно назначить 2");
  assert.equal(visual.tone, "neutral");
});

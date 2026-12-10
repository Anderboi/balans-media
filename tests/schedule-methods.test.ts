import assert from "node:assert/strict";
import test from "node:test";
import {
  isPublicationMethodCompatible, publicationLabel, publicationMethodCategory, publicationMethodsForFormat,
  publicationMethodsForPlatform, publicationMethodDefinition,
} from "../src/lib/publication-methods.ts";
import { canPlace, fitsSlot, preserveSlotTargets, slotTargets, templateSchema, type ScheduleSlot } from "../src/lib/schedule-template.ts";
import { slotCompletion, weekCompletion } from "../src/lib/schedule-completion.ts";
import type { PublicationEntry } from "../src/lib/publications.ts";
import { scheduleEntryCategory, scheduleSlotCategory } from "../src/components/schedule/schedule-content-category.ts";

const monday = "2026-12-07";

function slot(overrides: Partial<ScheduleSlot> = {}): ScheduleSlot {
  return {
    id: "slot", day: 0, title: "Слот", description: "", time: "19:00", format: "video",
    platforms: ["instagram"], ...overrides,
  };
}

function entry(id: string, platform: string, method: PublicationEntry["publication_method"], changes: Partial<PublicationEntry> = {}): PublicationEntry {
  return {
    id, item_id: `item-${id}`, platform_key: platform, revision: 0, status: "reserve",
    scheduled_on: null, published_on: null, published_url: null, publication_method: method,
    material: { title: `Материал ${id}`, format: "video" }, platform: { label: platform },
    ...changes,
  };
}

test("справочник способов связывает площадку, способ, формат и оформление", () => {
  assert.equal(isPublicationMethodCompatible("instagram", "reels", "video"), true);
  assert.equal(isPublicationMethodCompatible("instagram", "reels", "carousel"), false);
  assert.equal(isPublicationMethodCompatible("instagram", "stories", "video"), true);
  assert.equal(isPublicationMethodCompatible("instagram", "stories", "carousel"), true);
  assert.equal(isPublicationMethodCompatible("instagram", "stories", "post"), false);
  assert.equal(isPublicationMethodCompatible("vk", "clips", "video"), true);
  assert.equal(isPublicationMethodCompatible("vk", "post", "post"), true);
  assert.equal(isPublicationMethodCompatible("tiktok", "video", "video"), true);
  assert.equal(isPublicationMethodCompatible("telegram", "post", "post"), true);
  assert.equal(isPublicationMethodCompatible("dzen", "article", "article"), true);
  assert.equal(isPublicationMethodCompatible("dzen", "article", "video"), false);
  assert.equal(isPublicationMethodCompatible("instagram", "clips", "video"), false);
  assert.equal(publicationMethodCategory("instagram", "stories"), "stories");
  assert.equal(publicationMethodCategory("instagram", "reels"), "video");
  assert.equal(publicationMethodCategory("telegram", "post"), "telegram");
  assert.equal(publicationLabel("instagram", "reels", "Instagram"), "Instagram Reels");
  assert.equal(publicationLabel("vk", "clips", "VK"), "VK Клипы");
  assert.equal(publicationLabel("instagram", null, "Instagram"), "Instagram");
});

test("способы площадки и формата фильтруются без дублирования", () => {
  assert.deepEqual(publicationMethodsForPlatform("instagram").map(({ method }) => method), ["reels", "stories", "carousel", "post"]);
  assert.deepEqual(publicationMethodsForFormat("instagram", "video").map(({ method }) => method), ["reels", "stories", "post"]);
  assert.deepEqual(publicationMethodsForFormat("instagram", "carousel").map(({ method }) => method), ["stories", "carousel", "post"]);
  assert.equal(publicationMethodDefinition("tiktok", "video")?.label, "TikTok Video");
});

test("legacy-слот без targets сохраняет совместимость по формату и площадке", () => {
  const legacy = slot();
  assert.deepEqual(slotTargets(legacy), [{ platformKey: "instagram", method: null }]);
  assert.equal(fitsSlot(legacy, monday, "video", "instagram"), true);
  assert.equal(fitsSlot(legacy, monday, "video", "instagram", "reels"), true);
  assert.equal(fitsSlot(legacy, monday, "video", "instagram", "stories"), true);
  assert.equal(fitsSlot(legacy, monday, "video", "vk"), false);
  assert.equal(fitsSlot(legacy, monday, "article", "instagram"), false);
});

test("явная цель требует совпадающий способ, но не угадывает legacy-выпуск", () => {
  const reels = slot({ id: "reels", targets: [{ platformKey: "instagram", method: "reels" }] });
  assert.equal(fitsSlot(reels, monday, "video", "instagram", "reels"), true);
  assert.equal(fitsSlot(reels, monday, "video", "instagram", "stories"), false);
  assert.equal(fitsSlot(reels, monday, "video", "instagram", null), false);
  assert.equal(fitsSlot(reels, monday, "video", "instagram"), false);
  const stories = slot({ id: "stories", targets: [{ platformKey: "instagram", method: "stories" }] });
  const storyEntry = entry("story", "instagram", "stories", { material: { title: "Stories", format: "video" } });
  assert.equal(fitsSlot(stories, monday, "video", "instagram", "stories"), true);
  assert.equal(fitsSlot(stories, monday, "video", "instagram", "reels"), false);
  assert.equal(canPlace(storyEntry, reels, monday, monday, []), false);
  assert.equal(canPlace(storyEntry, stories, monday, monday, []), true);
});

test("Stories принимает видео и изображение, представленное каруселью", () => {
  const storyCarousel = slot({
    id: "stories-carousel", format: "carousel", platforms: ["instagram"],
    targets: [{ platformKey: "instagram", method: "stories" }],
  });
  assert.equal(fitsSlot(storyCarousel, monday, "carousel", "instagram", "stories"), true);
  assert.equal(fitsSlot(storyCarousel, monday, "video", "instagram", "stories"), false);
});

test("многоплатформенный слот Reels + Clips + TikTok Video закрывается тремя выпусками", () => {
  const multi = slot({
    id: "multi", format: "video", platforms: ["instagram", "vk", "tiktok"],
    targets: [
      { platformKey: "instagram", method: "reels" },
      { platformKey: "vk", method: "clips" },
      { platformKey: "tiktok", method: "video" },
    ],
  });
  const releases = [
    entry("reels", "instagram", "reels", { status: "scheduled", scheduled_on: monday, schedule_slot: multi.id }),
    entry("clips", "vk", "clips", { status: "scheduled", scheduled_on: monday, schedule_slot: multi.id }),
    entry("tiktok", "tiktok", "video", { status: "published", scheduled_on: monday, schedule_slot: multi.id, published_on: monday, published_url: "https://example.org/p" }),
  ];
  const completion = slotCompletion(multi, monday, releases);
  assert.deepEqual(completion.assignedPlatforms, ["instagram", "vk", "tiktok"]);
  assert.deepEqual(completion.freePlatforms, []);
  assert.deepEqual(completion.blockedPlatforms, []);
  assert.equal(completion.complete, true);
  assert.equal(weekCompletion([{ slot: multi, date: monday }], releases).percent, 100);
  assert.equal(fitsSlot(multi, monday, "video", "vk", "video"), false);
});

test("несовместимый выпуск не заполняет позицию и помечается как занятая позиция", () => {
  const reels = slot({ id: "reels", targets: [{ platformKey: "instagram", method: "reels" }] });
  const legacy = entry("legacy", "instagram", null, {
    status: "scheduled", scheduled_on: monday, schedule_slot: reels.id,
    material: { title: "Legacy", format: "video" },
  });
  const completion = slotCompletion(reels, monday, [legacy]);
  assert.deepEqual(completion.assignedPlatforms, []);
  assert.deepEqual(completion.freePlatforms, []);
  assert.deepEqual(completion.blockedPlatforms, ["instagram"]);
  assert.deepEqual(completion.blockedEntries.map(({ id }) => id), ["legacy"]);
  assert.equal(completion.complete, false);
  assert.equal(completion.partial, true);
});

test("схема шаблона принимает legacy и явные цели, но отклоняет некорректные", () => {
  assert.equal(templateSchema.safeParse([slot()]).success, true);
  assert.equal(templateSchema.safeParse([slot({ targets: [{ platformKey: "instagram", method: null }] })]).success, true);
  assert.equal(templateSchema.safeParse([slot({ targets: [{ platformKey: "instagram", method: "reels" }] })]).success, true);
  assert.equal(templateSchema.safeParse([slot({ targets: [{ platformKey: "instagram", method: "article" }] })]).success, false);
  assert.equal(templateSchema.safeParse([slot({
    targets: [{ platformKey: "instagram", method: "reels" }, { platformKey: "instagram", method: "stories" }],
  })]).success, false);
  assert.equal(templateSchema.safeParse([slot({
    platforms: ["instagram", "vk"], targets: [{ platformKey: "instagram", method: "reels" }],
  })]).success, false);
  assert.equal(templateSchema.safeParse([slot({
    platforms: ["instagram", "vk"], targets: [
      { platformKey: "instagram", method: "reels" }, { platformKey: "vk", method: "clips" },
    ],
  })]).success, true);
});

test("старый клиент не теряет цели, если набор площадок не изменился", () => {
  const stored = [slot({ id: "a", targets: [{ platformKey: "instagram", method: "reels" }] })];
  const legacyIncoming = [slot({ id: "a" })];
  assert.deepEqual(preserveSlotTargets(legacyIncoming, stored)[0].targets, [{ platformKey: "instagram", method: "reels" }]);

  const changedPlatforms = [slot({ id: "a", platforms: ["vk"] })];
  assert.equal(preserveSlotTargets(changedPlatforms, stored)[0].targets, undefined);

  const explicit = [slot({ id: "a", targets: [{ platformKey: "instagram", method: "stories" }] })];
  assert.deepEqual(preserveSlotTargets(explicit, stored)[0].targets, [{ platformKey: "instagram", method: "stories" }]);
});

test("категории выпуска и слота берутся из явного способа", () => {
  assert.equal(scheduleEntryCategory(entry("reels", "instagram", "reels")), "video");
  assert.equal(scheduleEntryCategory(entry("stories", "instagram", "stories", { material: { title: "S", format: "video" } })), "stories");
  assert.equal(scheduleEntryCategory(entry("telegram", "telegram", "post", { material: { title: "T", format: "post" } })), "telegram");
  assert.equal(scheduleEntryCategory(entry("legacy", "instagram", null)), "video");
  const stories = slot({
    id: "stories", format: "video", targets: [{ platformKey: "instagram", method: "stories" }],
  });
  assert.equal(scheduleSlotCategory(stories), "stories");
  const multi = slot({
    id: "multi", format: "video", platforms: ["instagram", "vk", "tiktok"],
    targets: [
      { platformKey: "instagram", method: "reels" },
      { platformKey: "vk", method: "clips" },
      { platformKey: "tiktok", method: "video" },
    ],
  });
  assert.equal(scheduleSlotCategory(multi), "video");
  const mixed = slot({
    id: "mixed", format: "video", platforms: ["instagram", "telegram"],
    targets: [{ platformKey: "instagram", method: "stories" }, { platformKey: "telegram", method: "post" }],
  });
  assert.equal(scheduleSlotCategory(mixed), null);
  assert.equal(scheduleSlotCategory(slot()), "video");
});

import assert from "node:assert/strict";
import test from "node:test";
import type { Publication, PublicationEntry } from "../src/lib/publications.ts";
import type { ScheduleSlot } from "../src/lib/schedule-template.ts";
import { slotCompletion, weekCompletion, type ScheduleTarget } from "../src/lib/schedule-completion.ts";
import {
  applyGroupMoveResult, defaultGroupSelection, groupByMaterial, groupMoveErrorMessage, groupReserveEntries,
  groupSelectionCanSubmit, groupSlotEntries, groupTargetOptions, materialCountLabel, planGroupAssignment,
  planGroupSelection, platformCountLabel, releaseCountLabel, reserveSummary, returnableReleaseIds,
} from "../src/lib/schedule-grouping.ts";
import { groupMoveError } from "../src/lib/publication-group.ts";
import { scheduleGroupCategory } from "../src/components/schedule/schedule-content-category.ts";

const monday = "2026-12-14";
const tuesday = "2026-12-15";
const today = "2026-12-10";
const title = "Материалы гостиной 01";

function slot(overrides: Partial<ScheduleSlot> = {}): ScheduleSlot {
  return {
    id: "multi", day: 0, title: "Эстетический ролик", description: "", time: "19:00",
    format: "video", platforms: ["instagram", "vk", "tiktok"],
    targets: [
      { platformKey: "instagram", method: "reels" },
      { platformKey: "vk", method: "clips" },
      { platformKey: "tiktok", method: "video" },
    ],
    ...overrides,
  };
}

function entry(
  id: string,
  itemId: string,
  platform: string,
  method: PublicationEntry["publication_method"],
  status: PublicationEntry["status"] = "reserve",
  changes: Partial<PublicationEntry> = {},
): PublicationEntry {
  const placed = status !== "reserve";
  return {
    id, item_id: itemId, platform_key: platform, revision: 0, status,
    scheduled_on: placed ? monday : null,
    published_on: status === "published" ? monday : null,
    published_url: status === "published" ? "https://example.org/published" : null,
    schedule_slot: placed ? "multi" : null,
    scheduled_time: placed ? "19:00" : null,
    publication_method: method,
    material: { title, format: "video" },
    platform: { label: platform },
    ...changes,
  };
}

function reserveThree() {
  return [
    entry("ig", "item-g", "instagram", "reels"),
    entry("vk", "item-g", "vk", "clips"),
    entry("tiktok", "item-g", "tiktok", "video"),
  ];
}

function groupOf(entries: PublicationEntry[]) {
  const group = groupByMaterial(entries)[0];
  assert.ok(group, "expected one material group");
  return group;
}

test("три выпуска одного материала образуют одну карточку резерва", () => {
  const releases = reserveThree();
  const groups = groupReserveEntries(releases);
  assert.equal(groups.length, 1);
  const [group] = groups;
  assert.equal(group.itemId, "item-g");
  assert.equal(group.releases.length, 3);
  assert.deepEqual(group.platformKeys, ["instagram", "vk", "tiktok"]);
  assert.deepEqual(group.platformEntries.map((platform) => platform.label), ["instagram", "vk", "tiktok"]);
  assert.equal(group.status, "reserve");
  assert.equal(group.movable.length, 3);
  assert.equal(reserveSummary(groups.length, releases.length), "1 материал · 3 выпуска");
});

test("одинаковое название не склеивает разные материалы", () => {
  const groups = groupByMaterial([
    entry("a", "item-a", "instagram", "reels"),
    entry("b", "item-b", "instagram", "reels"),
  ]);
  assert.equal(groups.length, 2);
  assert.deepEqual(groups.map((group) => group.itemId).sort(), ["item-a", "item-b"]);
  assert.ok(groups.every((group) => group.title === title));
});

test("два способа одной площадки сохраняются как два выпуска", () => {
  const releases = [
    entry("reels", "item-g", "instagram", "reels"),
    entry("stories", "item-g", "instagram", "stories"),
  ];
  const group = groupOf(releases);
  assert.equal(group.releases.length, 2);
  assert.deepEqual(group.platformKeys, ["instagram"]);
  assert.deepEqual(group.platformEntries.map((platform) => platform.method), ["reels", "stories"]);
  assert.equal(platformCountLabel(group.platformKeys.length), "1 площадка");

  const assignment = planGroupAssignment({
    group,
    releases,
    slot: slot({ id: "legacy", title: "Legacy", platforms: ["instagram"], targets: undefined }),
    date: monday,
    today,
    entries: releases,
  });
  assert.equal(assignment.fullMatch, false);
  assert.deepEqual(assignment.plan.duplicatePlatforms, ["instagram"]);
  assert.deepEqual(defaultGroupSelection(assignment), ["reels"]);
});

test("одиночный выпуск остаётся компактной группой без лишних счётчиков", () => {
  const group = groupOf([entry("ig", "item-g", "instagram", "reels")]);
  assert.equal(group.releases.length, 1);
  assert.equal(group.status, "reserve");
  assert.equal(releaseCountLabel(group.releases.length), "1 выпуск");
  assert.equal(platformCountLabel(group.platformKeys.length), "1 площадка");
});

test("разные даты и слоты не объединяются даже для одного материала", () => {
  const first = slot();
  const second = slot({ id: "other", day: 1, title: "Другой слот", time: "12:00" });
  const entries = [
    entry("a", "item-g", "instagram", "reels", "scheduled", { scheduled_on: monday, schedule_slot: first.id }),
    entry("b", "item-g", "vk", "clips", "scheduled", { scheduled_on: tuesday, schedule_slot: first.id }),
    entry("c", "item-g", "tiktok", "video", "scheduled", { scheduled_on: monday, schedule_slot: second.id }),
  ];
  assert.equal(groupSlotEntries(entries, first, monday).length, 1);
  assert.equal(groupSlotEntries(entries, first, monday)[0].releases.length, 1);
  assert.equal(groupSlotEntries(entries, first, tuesday)[0].releases.length, 1);
  assert.equal(groupSlotEntries(entries, second, monday)[0].releases.length, 1);
  assert.equal(groupSlotEntries(entries, second, tuesday).length, 0);
});

test("частичная заполненность считается по выпускам, а не по группам", () => {
  const entries = [
    entry("ig", "item-g", "instagram", "reels", "scheduled"),
    entry("vk", "item-g", "vk", "clips", "scheduled"),
  ];
  const completion = slotCompletion(slot(), monday, entries);
  assert.deepEqual(completion.assignedPlatforms, ["instagram", "vk"]);
  assert.deepEqual(completion.freePlatforms, ["tiktok"]);
  assert.equal(completion.complete, false);
  assert.equal(completion.partial, true);

  const group = groupSlotEntries(entries, slot(), monday)[0];
  assert.equal(group.releases.length, completion.entries.length);
  assert.equal(group.platformKeys.length, 2);

  const afterGrouping = slotCompletion(slot(), monday, [...entries]);
  assert.deepEqual(afterGrouping.assignedPlatforms, completion.assignedPlatforms);
  assert.deepEqual(afterGrouping.freePlatforms, completion.freePlatforms);
  assert.equal(afterGrouping.complete, completion.complete);
});

test("смешанная группа scheduled/published не считается опубликованной", () => {
  const published = entry("published", "item-g", "instagram", "reels", "published", {
    scheduled_on: monday, schedule_slot: "multi", published_on: monday,
  });
  const scheduled = entry("scheduled", "item-g", "vk", "clips", "scheduled", {
    scheduled_on: monday, schedule_slot: "multi",
  });
  const group = groupSlotEntries([published, scheduled], slot(), monday)[0];
  assert.equal(group.status, "scheduled");
  assert.equal(group.allPublished, false);
  assert.deepEqual(group.published.map((release) => release.id), ["published"]);
  assert.deepEqual(group.movable.map((release) => release.id), ["scheduled"]);

  const completion = slotCompletion(slot(), monday, [published, scheduled]);
  assert.deepEqual(completion.assignedPlatforms, ["instagram", "vk"]);
  assert.equal(completion.complete, false);
  assert.equal(completion.partial, true);
});

test("полностью опубликованная группа помечается опубликованной", () => {
  const published = [
    entry("ig", "item-g", "instagram", "reels", "published", { scheduled_on: monday, schedule_slot: "multi", published_on: monday }),
    entry("vk", "item-g", "vk", "clips", "published", { scheduled_on: monday, schedule_slot: "multi", published_on: monday }),
  ];
  const group = groupSlotEntries(published, slot(), monday)[0];
  assert.equal(group.allPublished, true);
  assert.equal(group.status, "published");
  assert.equal(group.movable.length, 0);
});

test("назначение всех совместимых выпусков проходит без подтверждения", () => {
  const releases = reserveThree();
  const group = groupOf(releases);
  const assignment = planGroupAssignment({
    group, releases, slot: slot(), date: monday, today, entries: releases,
  });
  assert.equal(assignment.fullMatch, true);
  assert.deepEqual(assignment.assignable.map((release) => release.id), ["ig", "vk", "tiktok"]);
  assert.deepEqual(assignment.uncoveredFreePlatforms, []);
  assert.deepEqual(defaultGroupSelection(assignment), ["ig", "vk", "tiktok"]);
});

test("частичное назначение требует подтверждения и не теряет занятую площадку", () => {
  const occupant = entry("occupant", "item-other", "instagram", "reels", "scheduled", {
    scheduled_on: monday, schedule_slot: "multi", material: { title: "Другой материал", format: "video" },
  });
  const releases = reserveThree();
  const group = groupOf(releases);
  const assignment = planGroupAssignment({
    group, releases, slot: slot(), date: monday, today, entries: [...releases, occupant],
  });
  assert.equal(assignment.fullMatch, false);
  assert.deepEqual(assignment.assignable.map((release) => release.id), ["vk", "tiktok"]);
  assert.deepEqual(assignment.plan.incompatible.map(({ release, reason }) => [release.id, reason]), [["ig", "position_occupied"]]);
  assert.deepEqual(assignment.plan.occupied, [{ platformKey: "instagram", publicationId: "occupant", status: "scheduled" }]);
  assert.deepEqual(defaultGroupSelection(assignment), ["vk", "tiktok"]);
});

test("несовместимая и прошедшая позиция не считаются назначением", () => {
  const wrongFormat = entry("wrong", "item-g", "instagram", "reels", "reserve", {
    material: { title, format: "article" },
  });
  const wrongPlan = planGroupSelection({
    releases: [wrongFormat], selectedIds: [wrongFormat.id], slot: slot(), date: monday, today, entries: [wrongFormat],
  });
  assert.equal(wrongPlan.fullMatch, false);
  assert.equal(wrongPlan.plan.incompatible[0]?.reason, "slot_incompatible");

  const normal = reserveThree();
  const past = planGroupSelection({
    releases: normal, selectedIds: normal.map((release) => release.id), slot: slot(), date: "2026-12-07", today, entries: normal,
  });
  assert.equal(past.fullMatch, false);
  assert.ok(past.plan.incompatible.every(({ reason }) => reason === "past"));
});

test("группа scheduled-выпусков переносится в другой слот одной операцией", () => {
  const target = slot({ id: "tue", day: 1, title: "Познавательный ролик", time: "19:00" });
  const scheduled = [
    entry("ig", "item-g", "instagram", "reels", "scheduled"),
    entry("vk", "item-g", "vk", "clips", "scheduled"),
    entry("tiktok", "item-g", "tiktok", "video", "scheduled"),
  ];
  const group = groupOf(scheduled);
  const assignment = planGroupAssignment({
    group, releases: scheduled, slot: target, date: tuesday, today, entries: scheduled,
  });
  assert.equal(assignment.fullMatch, true);
  assert.deepEqual(assignment.assignable.map((release) => release.id), ["ig", "vk", "tiktok"]);
});

test("возврат в резерв берёт только scheduled и никогда не переносит published", () => {
  const entries = [
    entry("ig", "item-g", "instagram", "reels", "scheduled"),
    entry("vk", "item-g", "vk", "clips", "published", { published_on: monday }),
    entry("tiktok", "item-g", "tiktok", "video", "scheduled"),
  ];
  const group = groupOf(entries);
  assert.deepEqual(returnableReleaseIds(group).sort(), ["ig", "tiktok"]);
  assert.equal(returnableReleaseIds(group).includes("vk"), false);
});

test("опубликованный выпуск нельзя включить в групповой перенос", () => {
  const published = entry("published", "item-g", "instagram", "reels", "published", {
    scheduled_on: monday, schedule_slot: "multi", published_on: monday,
  });
  const plan = planGroupSelection({
    releases: [published], selectedIds: [published.id], slot: slot(), date: monday, today, entries: [published],
  });
  assert.deepEqual(plan.plan.published.map((release) => release.id), ["published"]);
  assert.equal(plan.fullMatch, false);
  assert.equal(plan.assignable.length, 0);
});

test("published-выпуск блокирует свою площадку, но не мешает остальным свободным", () => {
  const published = entry("published", "item-other", "instagram", "reels", "published", {
    scheduled_on: monday, schedule_slot: "multi", published_on: monday,
    material: { title: "Опубликованный материал", format: "video" },
  });
  const free = [
    entry("vk", "item-g", "vk", "clips"),
    entry("tiktok", "item-g", "tiktok", "video"),
  ];
  const group = groupOf(free);
  const assignment = planGroupAssignment({
    group, releases: free, slot: slot(), date: monday, today, entries: [...free, published],
  });
  assert.equal(assignment.fullMatch, true);
  assert.deepEqual(assignment.assignable.map((release) => release.id), ["vk", "tiktok"]);
  assert.deepEqual(assignment.plan.occupied.map((occupant) => occupant.platformKey), ["instagram"]);

  const completion = slotCompletion(slot(), monday, [...free, published].map((release) => release.status === "reserve"
    ? { ...release, status: "scheduled" as const, scheduled_on: monday, schedule_slot: "multi" } : release));
  assert.deepEqual(completion.assignedPlatforms, ["instagram", "vk", "tiktok"]);
  assert.equal(completion.complete, true);
  assert.equal(weekCompletion([{ slot: slot(), date: monday }], [...free, published]).percent, 0);
});

test("несколько целей для выбора слота показывают совместимость и не предлагают полностью чужие", () => {
  const article = slot({ id: "article", day: 2, title: "Статья", format: "article", platforms: ["dzen"], targets: [{ platformKey: "dzen", method: "article" }] });
  const releases = reserveThree();
  const targets: ScheduleTarget[] = [{ slot: slot(), date: monday }, { slot: article, date: "2026-12-16" }];
  const options = groupTargetOptions({
    targets, releases, selectedIds: releases.map((release) => release.id), today, entries: releases,
  });
  assert.equal(options.length, 1);
  assert.equal(options[0].coveredTargets, 3);
  assert.equal(options[0].totalTargets, 3);
});

test("выбор состава не допускает две цели одной площадки и пустой набор", () => {
  const one = entry("ig", "item-g", "instagram", "reels");
  const another = entry("ig-2", "item-g", "instagram", "stories");
  assert.equal(groupSelectionCanSubmit([one]), true);
  assert.equal(groupSelectionCanSubmit([one, another]), false);
  assert.equal(groupSelectionCanSubmit([]), false);
  assert.equal(groupSelectionCanSubmit([one, { ...one }]), false);
});

test("ответ сервера обновляет все подтверждённые выпуски", () => {
  const updates: Record<string, Publication> = {};
  const result = {
    data: [
      { id: "a", item_id: "item-g", platform_key: "instagram", revision: 2, status: "scheduled" as const, scheduled_on: monday, published_on: null, published_url: null },
      { id: "b", item_id: "item-g", platform_key: "vk", revision: 3, status: "scheduled" as const, scheduled_on: monday, published_on: null, published_url: null },
    ],
  };
  const outcome = applyGroupMoveResult(updates, result);
  assert.equal(outcome.error, null);
  assert.equal(outcome.updates.a.revision, 2);
  assert.equal(outcome.updates.b.revision, 3);
  assert.equal(Object.keys(outcome.updates).length, 2);
});

test("ошибка сервера не меняет локальные ревизии", () => {
  const updates: Record<string, Publication> = {
    a: { id: "a", item_id: "item-g", platform_key: "instagram", revision: 1, status: "reserve", scheduled_on: null, published_on: null, published_url: null },
  };
  const outcome = applyGroupMoveResult(updates, {
    error: { code: "position_occupied", message: "На эту площадку уже назначен выпуск.", platformKey: "vk" },
  });
  assert.equal(outcome.updates, updates);
  assert.equal(outcome.error?.code, "position_occupied");
  assert.equal(outcome.updates.a.revision, 1);
});

test("группировка не меняет расчёт заполненности недели", () => {
  const entries = reserveThree().map((release) => ({
    ...release, status: "scheduled" as const, scheduled_on: monday, schedule_slot: "multi",
  }));
  const targets: ScheduleTarget[] = [{ slot: slot(), date: monday }];
  const before = weekCompletion(targets, entries);
  assert.equal(before.percent, 100);
  const grouped = groupSlotEntries(entries, slot(), monday);
  assert.equal(grouped.length, 1);
  assert.equal(grouped[0].platformKeys.length, before.assignedSlots * 3);
  const after = weekCompletion(targets, [...entries]);
  assert.equal(after.percent, before.percent);
  assert.equal(after.assignedSlots, before.assignedSlots);
});

test("итоговые подписи используют правильные формы", () => {
  assert.equal(materialCountLabel(1), "1 материал");
  assert.equal(materialCountLabel(3), "3 материала");
  assert.equal(materialCountLabel(5), "5 материалов");
  assert.equal(releaseCountLabel(2), "2 выпуска");
  assert.equal(releaseCountLabel(11), "11 выпусков");
  assert.equal(releaseCountLabel(21), "21 выпуск");
  assert.equal(platformCountLabel(2), "2 площадки");
  assert.equal(platformCountLabel(5), "5 площадок");
  assert.equal(reserveSummary(3, 6), "3 материала · 6 выпусков");
  assert.equal(reserveSummary(1, 1), "1 материал · 1 выпуск");
});

test("категория группы устойчива к нескольким способам одной площадки", () => {
  const reels = entry("reels", "item-g", "instagram", "reels");
  const stories = entry("stories", "item-g", "instagram", "stories");
  assert.equal(scheduleGroupCategory(groupOf([reels, stories])), "video");
  assert.equal(scheduleGroupCategory(groupOf([stories])), "stories");
});

test("отсутствующий RPC не маскируется как обычный конфликт", () => {
  const error = groupMoveError({
    code: "PGRST202",
    message: "Could not find the function public.move_publication_group(payload) in the schema cache",
  });
  assert.equal(error.code, "rpc_unavailable");
  assert.match(error.message, /20261210150000_atomic_publication_group\.sql/);
  assert.equal(groupMoveError({ code: "42501", message: "permission denied" }).code, "access");
});

test("ошибка занятой позиции называет конфликтующую площадку", () => {
  const error = groupMoveError({
    code: "PT409",
    message: "position_occupied",
    details: JSON.stringify({ platformKey: "instagram" }),
  });
  assert.equal(groupMoveErrorMessage(error, (key) => key === "instagram" ? "Instagram" : key), "Площадка «Instagram» уже занята в выбранном слоте. Обновите график и выберите другую цель.");

  const methodConflict = groupMoveError({
    code: "PT409",
    message: "active_method_conflict",
    details: JSON.stringify({ platformKey: "vk" }),
  });
  assert.equal(methodConflict.code, "active_method_conflict");
  assert.equal(groupMoveErrorMessage(methodConflict, () => "VK Клипы"),
    "У материала уже есть активный выпуск на площадке «VK Клипы» с тем же способом. Обновите график.");
});

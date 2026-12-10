import assert from "node:assert/strict";
import test from "node:test";
import type { PublicationEntry } from "../src/lib/publications.ts";
import type { ScheduleSlot } from "../src/lib/schedule-template.ts";
import {
  groupMoveError, groupMoveRequestSchema, planPublicationGroup,
} from "../src/lib/publication-group.ts";

const date = "2026-12-14";
const today = "2026-12-10";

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
  id: string, platform: string, method: PublicationEntry["publication_method"],
  status: PublicationEntry["status"] = "reserve", changes: Partial<PublicationEntry> = {},
): PublicationEntry {
  const placed = status === "scheduled" || status === "published";
  return {
    id, item_id: "item-1", platform_key: platform, revision: 0, status,
    scheduled_on: placed ? date : null,
    published_on: status === "published" ? date : null,
    published_url: status === "published" ? "https://example.org/published" : null,
    schedule_slot: placed ? "multi" : null,
    scheduled_time: placed ? "19:00" : null,
    publication_method: method,
    material: { title: `Материал ${id}`, format: "video" },
    platform: { label: platform },
    ...changes,
  };
}

const releases = [
  entry("ig", "instagram", "reels"),
  entry("vk", "vk", "clips"),
  entry("tiktok", "tiktok", "video"),
];

test("три reserve-выпуска одного материала готовы к групповому назначению", () => {
  const plan = planPublicationGroup({
    releases, selectedIds: ["ig", "vk", "tiktok"], slot: slot(), date, today, entries: releases,
  });
  assert.equal(plan.canApply, true);
  assert.deepEqual(plan.compatible.map((release) => release.id), ["ig", "vk", "tiktok"]);
  assert.deepEqual(plan.missingPlatforms, []);
  assert.equal(plan.occupied.length, 0);
});

test("группа может быть назначена частично: две из трёх площадок", () => {
  const plan = planPublicationGroup({
    releases, selectedIds: ["ig", "vk"], slot: slot(), date, today, entries: releases,
  });
  assert.equal(plan.canApply, true);
  assert.deepEqual(plan.compatible.map((release) => release.id), ["ig", "vk"]);
  assert.deepEqual(plan.missingPlatforms, ["tiktok"]);
});

test("занятая scheduled-позиция делает выпуск несовместимым", () => {
  const occupant = entry("occupant", "instagram", "reels", "scheduled",
    { item_id: "item-2", material: { title: "Занято", format: "video" } });
  const entries = [...releases, occupant];
  const plan = planPublicationGroup({
    releases, selectedIds: ["ig", "vk", "tiktok"], slot: slot(), date, today, entries,
  });
  assert.equal(plan.canApply, false);
  assert.deepEqual(plan.incompatible.map(({ release, reason }) => [release.id, reason]), [["ig", "position_occupied"]]);
  assert.deepEqual(plan.occupied.map(({ platformKey, publicationId }) => [platformKey, publicationId]), [["instagram", "occupant"]]);
  assert.deepEqual(plan.missingPlatforms, ["instagram"]);
});

test("занятая published-позиция блокирует назначение", () => {
  const occupant = entry("archived", "instagram", "reels", "published",
    { item_id: "item-2", material: { title: "Опубликовано", format: "video" } });
  const plan = planPublicationGroup({
    releases, selectedIds: ["ig"], slot: slot(), date, today, entries: [...releases, occupant],
  });
  assert.equal(plan.canApply, false);
  assert.deepEqual(plan.occupied, [{ platformKey: "instagram", publicationId: "archived", status: "published" }]);
});

test("несовместимый способ и формат отклоняются до назначения", () => {
  const wrongMethod = entry("wrong-method", "instagram", "carousel");
  const wrongFormat = entry("wrong-format", "instagram", "reels", "reserve",
    { material: { title: "Статья", format: "article" } });
  for (const release of [wrongMethod, wrongFormat]) {
    const plan = planPublicationGroup({
      releases: [release], selectedIds: [release.id], slot: slot(), date, today, entries: [release],
    });
    assert.equal(plan.canApply, false);
    assert.equal(plan.incompatible[0]?.reason, "slot_incompatible");
  }
});

test("выпуски разных материалов не группируются", () => {
  const other = entry("other", "vk", "clips", "reserve", { item_id: "item-2" });
  const plan = planPublicationGroup({
    releases: [releases[0], other], selectedIds: ["ig", "other"], slot: slot(), date, today, entries: [],
  });
  assert.equal(plan.differentMaterials, true);
  assert.equal(plan.canApply, false);
});

test("повторяющиеся ID и отсутствующие выпуски не дают плана", () => {
  const duplicate = planPublicationGroup({
    releases, selectedIds: ["ig", "ig"], slot: slot(), date, today, entries: releases,
  });
  assert.deepEqual(duplicate.duplicateIds, ["ig"]);
  assert.equal(duplicate.canApply, false);

  const missing = planPublicationGroup({
    releases, selectedIds: ["ig", "missing"], slot: slot(), date, today, entries: releases,
  });
  assert.deepEqual(missing.missingIds, ["missing"]);
  assert.equal(missing.canApply, false);
});

test("опубликованный выпуск нельзя включить в группу, но его можно не выбирать", () => {
  const archived = entry("archived-item", "instagram", "reels", "published",
    { scheduled_on: "2026-12-07", schedule_slot: "archived-slot" });
  const selectedPublished = planPublicationGroup({
    releases: [archived], selectedIds: [archived.id], slot: slot(), date, today, entries: [archived],
  });
  assert.deepEqual(selectedPublished.published.map(({ id }) => id), [archived.id]);
  assert.equal(selectedPublished.canApply, false);

  const scheduled = [
    entry("ig", "instagram", "reels", "scheduled", { scheduled_on: "2026-12-21", schedule_slot: "other" }),
    entry("vk", "vk", "clips", "scheduled", { scheduled_on: "2026-12-21", schedule_slot: "other" }),
  ];
  const remaining = planPublicationGroup({
    releases: [archived, ...scheduled], selectedIds: ["ig", "vk"], slot: slot(), date, today, entries: [archived, ...scheduled],
  });
  assert.equal(remaining.canApply, true);
  assert.deepEqual(remaining.published, []);
});

test("группа scheduled-выпусков переносится в другой слот, если позиция свободна", () => {
  const scheduled = [
    entry("ig", "instagram", "reels", "scheduled", { scheduled_on: "2026-12-21", schedule_slot: "other" }),
    entry("vk", "vk", "clips", "scheduled", { scheduled_on: "2026-12-21", schedule_slot: "other" }),
  ];
  const plan = planPublicationGroup({
    releases: scheduled, selectedIds: ["ig", "vk"], slot: slot(), date, today, entries: scheduled,
  });
  assert.equal(plan.canApply, true);
  assert.deepEqual(plan.compatible.map(({ id }) => id), ["ig", "vk"]);
});

test("уже назначенный на эту позицию выпуск отмечается отдельно", () => {
  const placed = entry("ig", "instagram", "reels", "scheduled");
  const plan = planPublicationGroup({
    releases: [placed], selectedIds: ["ig"], slot: slot(), date, today, entries: [placed],
  });
  assert.equal(plan.canApply, true);
  assert.deepEqual(plan.alreadyPositioned.map(({ id }) => id), ["ig"]);
  assert.equal(plan.compatible.length, 0);
});

test("Stories принимает видео, карусель и отклоняет несовместимую цель", () => {
  const storiesSlot = slot({
    id: "stories", title: "Stories", format: "video", platforms: ["instagram"],
    targets: [{ platformKey: "instagram", method: "stories" }],
  });
  const video = entry("story-video", "instagram", "stories");
  const plan = planPublicationGroup({
    releases: [video], selectedIds: ["story-video"], slot: storiesSlot, date, today, entries: [video],
  });
  assert.equal(plan.canApply, true);
  const wrong = entry("wrong", "instagram", "reels");
  const wrongPlan = planPublicationGroup({
    releases: [wrong], selectedIds: ["wrong"], slot: storiesSlot, date, today, entries: [wrong],
  });
  assert.equal(wrongPlan.canApply, false);
  assert.equal(wrongPlan.incompatible[0]?.reason, "slot_incompatible");
});

test("запрос группы валидирует дубликаты, цель и ревизию шаблона", () => {
  const base = {
    publications: [{ id: "00000000-0000-4000-8000-000000000001", revision: 0 }],
    target: { date, slot: "multi" },
    templateRevision: 3,
  };
  assert.equal(groupMoveRequestSchema.safeParse(base).success, true);
  assert.equal(groupMoveRequestSchema.safeParse({ ...base, publications: [base.publications[0], base.publications[0]] }).success, false);
  assert.equal(groupMoveRequestSchema.safeParse({ ...base, templateRevision: null }).success, false);
  assert.equal(groupMoveRequestSchema.safeParse({ ...base, target: null, templateRevision: null }).success, true);
  assert.equal(groupMoveRequestSchema.safeParse({ ...base, publications: [] }).success, false);
});

test("ошибки RPC переводятся в структурированный результат", () => {
  const occupied = groupMoveError({
    code: "PT409",
    message: "position_occupied",
    details: JSON.stringify({ publicationId: "pub-1", platformKey: "instagram", slotId: "mon-video", date }),
  });
  assert.deepEqual(occupied, {
    code: "position_occupied", message: "На эту площадку в выбранном слоте уже назначен или опубликован выпуск.",
    publicationId: "pub-1", platformKey: "instagram", slotId: "mon-video", date,
  });
  assert.equal(groupMoveError({ code: "23505", message: "duplicate key" }).code, "conflict");
  assert.equal(groupMoveError({ code: "42501", message: "permission denied" }).code, "access");
  assert.equal(groupMoveError({ code: "PT412", message: "template_changed" }).code, "template_changed");
  assert.equal(groupMoveError({
    code: "PT409", message: "active_method_conflict", details: JSON.stringify({ platformKey: "vk" }),
  }).code, "active_method_conflict");
  assert.equal(groupMoveError({ code: "PT409", message: "unique_conflict" }).code, "conflict");
  assert.equal(groupMoveError({ code: "XX000", message: "unexpected" }).code, "conflict");
});

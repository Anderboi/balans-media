import assert from "node:assert/strict";
import test from "node:test";
import {
  findSlotOccupant, occupiesSlot, occupiesSlotStatus, occupiedSlotMessage, sameSlotPosition, slotPositionOf,
  type SlotOccupant, type SlotPosition,
} from "../src/lib/schedule-slot-occupancy.ts";

const position: SlotPosition = {
  workspaceId: "workspace-a",
  date: "2026-12-07",
  slotId: "mon-video",
  platformKey: "vk",
};

function occupant(id: string, changes: Partial<SlotOccupant> = {}): SlotOccupant {
  return {
    id,
    workspace_id: "workspace-a",
    platform_key: "vk",
    status: "scheduled",
    scheduled_on: "2026-12-07",
    schedule_slot: "mon-video",
    ...changes,
  };
}

test("свободная позиция не имеет занявшего выпуска", () => {
  assert.equal(findSlotOccupant([], position), undefined);
  assert.equal(findSlotOccupant([occupant("other", { schedule_slot: "other-slot" })], position), undefined);
});

test("scheduled-выпуск занимает позицию", () => {
  const scheduled = occupant("scheduled");
  assert.equal(occupiesSlot(scheduled), true);
  assert.deepEqual(slotPositionOf(scheduled), position);
  assert.equal(findSlotOccupant([scheduled], position)?.id, "scheduled");
});

test("published-выпуск занимает ту же позицию", () => {
  const published = occupant("published", { status: "published" });
  assert.equal(occupiesSlot(published), true);
  assert.equal(findSlotOccupant([published], position)?.id, "published");
});

test("разные площадки одного слота не конфликтуют", () => {
  const instagram = occupant("instagram", { platform_key: "instagram" });
  assert.equal(findSlotOccupant([instagram], position), undefined);
  assert.equal(findSlotOccupant([instagram], { ...position, platformKey: "instagram" })?.id, "instagram");
});

test("один слот в разные календарные даты не конфликтует", () => {
  const nextWeek = occupant("next-week", { scheduled_on: "2026-12-14" });
  assert.equal(findSlotOccupant([nextWeek], position), undefined);
});

test("данные разных workspace не конфликтуют", () => {
  const foreign = occupant("foreign", { workspace_id: "workspace-b" });
  assert.equal(findSlotOccupant([foreign], position), undefined);
});

test("повторное сохранение того же выпуска не считает его конфликтом", () => {
  const release = occupant("release");
  assert.equal(findSlotOccupant([release], position, release.id), undefined);
  assert.equal(findSlotOccupant([release], position, "another-id")?.id, "release");
});

test("переход scheduled → published сохраняет позицию", () => {
  const scheduled = occupant("release");
  const published = { ...scheduled, status: "published" as const };
  assert.equal(sameSlotPosition(slotPositionOf(scheduled)!, slotPositionOf(published)!), true);
  assert.equal(occupiesSlot(published), true);
});

test("возврат в резерв освобождает позицию", () => {
  const reserve = occupant("release", {
    status: "reserve", scheduled_on: null, schedule_slot: null,
  });
  assert.equal(occupiesSlot(reserve), false);
  assert.equal(findSlotOccupant([reserve], position), undefined);
});

test("выпуски вне шаблона и без слота не занимают позицию", () => {
  const outside = occupant("outside", { schedule_slot: null });
  const undated = occupant("undated", { scheduled_on: null });
  assert.equal(occupiesSlot(outside), false);
  assert.equal(occupiesSlot(undated), false);
  assert.equal(findSlotOccupant([outside, undated], position), undefined);
});

test("статус определяет занятость, а не наличие даты", () => {
  assert.equal(occupiesSlotStatus("scheduled"), true);
  assert.equal(occupiesSlotStatus("published"), true);
  assert.equal(occupiesSlotStatus("reserve"), false);
});

test("сообщение о занятой позиции соответствует контракту", () => {
  assert.equal(occupiedSlotMessage, "На эту площадку в выбранном слоте уже назначен или опубликован выпуск.");
});

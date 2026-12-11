import assert from "node:assert/strict";
import test from "node:test";
import { editorialSchedule } from "../src/lib/schedule-editorial-template.ts";
import { fitsSlot, templateSchema } from "../src/lib/schedule-template.ts";
import { shiftDate } from "../src/lib/publications.ts";

test("editorial preset contains 14 slots and 21 releases on the agreed days", () => {
  assert.deepEqual(templateSchema.parse(editorialSchedule), editorialSchedule);
  assert.equal(editorialSchedule.length, 14);
  assert.deepEqual(
    Array.from({ length: 7 }, (_, day) => editorialSchedule
      .filter((slot) => slot.day === day).reduce((count, slot) => count + slot.platforms.length, 0)),
    [4, 3, 4, 4, 5, 1, 0],
  );
  assert.ok(editorialSchedule.every((slot) => slot.description && slot.brief && slot.targets));
});

test("editorial preset explicitly sets video, carousel and Stories methods", () => {
  for (const id of ["mon-video", "wed-video", "fri-video"]) {
    assert.deepEqual(editorialSchedule.find((slot) => slot.id === id)?.targets, [
      { platformKey: "instagram", method: "reels" },
      { platformKey: "vk", method: "clips" },
      { platformKey: "tiktok", method: "video" },
    ]);
  }
  const stories = editorialSchedule.filter((slot) => slot.targets?.some((target) => target.method === "stories"));
  assert.deepEqual(stories.map(({ day, format }) => [day, format]), [[0, "carousel"], [3, "carousel"], [4, "video"]]);
  for (const slot of editorialSchedule) {
    for (const { platformKey, method } of slot.targets ?? []) {
      assert.ok(fitsSlot(slot, shiftDate("2026-12-14", slot.day), slot.format, platformKey, method));
    }
  }
});

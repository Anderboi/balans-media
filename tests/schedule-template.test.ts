import assert from "node:assert/strict";
import test from "node:test";
import type { PublicationEntry } from "../src/lib/publications.ts";
import { canPlace, defaultSchedule, fitsSlot, templateSchema } from "../src/lib/schedule-template.ts";

const video: PublicationEntry = {
  id: "entry", item_id: "material", platform_key: "vk", revision: 0, status: "reserve",
  scheduled_on: null, published_on: null, published_url: null,
  material: { title: "Интерьер", format: "video" }, platform: { label: "VK" },
};

test("типовой график повторяется по дням и различает форматы и площадки", () => {
  assert.ok(templateSchema.safeParse(defaultSchedule).success);
  const monday = defaultSchedule.find(({ id }) => id === "mon-video")!;
  const threads = defaultSchedule.find(({ id }) => id === "threads-0")!;
  assert.equal(fitsSlot(monday, "2026-12-07", "video", "vk"), true);
  assert.equal(fitsSlot(monday, "2026-12-14", "video", "instagram"), true);
  assert.equal(fitsSlot(monday, "2026-12-08", "video", "vk"), false);
  assert.equal(fitsSlot(monday, "2026-12-07", "post", "vk"), false);
  assert.equal(fitsSlot(monday, "2026-12-07", "video", "threads"), false);
  assert.equal(fitsSlot(threads, "2026-12-07", "post", "threads"), true);
  assert.equal(defaultSchedule.filter(({ day }) => day === 6).length, 0);
  assert.equal(templateSchema.safeParse([monday, monday]).success, false);
});

test("занятый слот блокирует только ту же площадку и дату", () => {
  const monday = defaultSchedule.find(({ id }) => id === "mon-video")!;
  const date = "2026-12-07";
  const placed: PublicationEntry = { ...video, id: "other", status: "scheduled", scheduled_on: date, schedule_slot: monday.id };
  const archived: PublicationEntry = {
    ...placed, id: "archived", status: "published",
    published_on: date, published_url: "https://example.com/published",
  };
  assert.equal(canPlace(video, monday, date, date, [placed]), false);
  assert.equal(canPlace(video, monday, date, date, [{ ...placed, platform_key: "instagram" }]), true);
  assert.equal(canPlace(video, monday, "2026-12-14", date, [placed]), true);
  assert.equal(canPlace(placed, monday, date, date, [placed]), true);
  assert.equal(canPlace({ ...video, status: "published" }, monday, date, date, []), false);
  assert.equal(canPlace(video, monday, date, date, [archived]), false);
  assert.equal(canPlace(video, monday, date, date, [{ ...archived, platform_key: "instagram" }]), true);
  assert.equal(canPlace(video, monday, "2026-12-14", date, [archived]), true);
});

test("позиционная занятость не зависит от текущего формата слота", () => {
  const monday = defaultSchedule.find(({ id }) => id === "mon-video")!;
  const date = "2026-12-07";
  const postSlot = { ...monday, format: "post" as const };
  const postEntry: PublicationEntry = { ...video, material: { ...video.material, format: "post" } };
  const stalePublished: PublicationEntry = {
    ...video, id: "archived", status: "published", scheduled_on: date, schedule_slot: monday.id,
    published_on: date, published_url: "https://example.com/published",
  };
  assert.equal(canPlace(postEntry, postSlot, date, date, []), true);
  assert.equal(canPlace(postEntry, postSlot, date, date, [stalePublished]), false);
});

test("совместимый слот доступен сегодня и позже, но недоступен в прошедший день", () => {
  const monday = defaultSchedule.find(({ id }) => id === "mon-video")!;
  for (const format of ["video", "post", "article", "carousel"] as const) {
    const slot = { ...monday, format };
    const entry = { ...video, material: { ...video.material, format } };
    assert.equal(canPlace(entry, slot, "2026-11-30", "2026-12-07", []), false);
    assert.equal(canPlace(entry, slot, "2026-12-07", "2026-12-07", []), true);
    assert.equal(canPlace(entry, slot, "2026-12-14", "2026-12-07", []), true);
  }
});

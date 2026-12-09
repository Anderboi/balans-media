import assert from "node:assert/strict";
import test from "node:test";
import { scheduleCategoryBadge, scheduleContentCategory } from "../src/components/schedule/schedule-content-category.ts";

test("визуальная категория следует существующим формату и площадке", () => {
  assert.equal(scheduleContentCategory("video", ["instagram"]), "video");
  assert.equal(scheduleContentCategory("article", ["dzen"]), "article");
  assert.equal(scheduleContentCategory("carousel", ["instagram", "vk"]), "carousel");
  assert.equal(scheduleContentCategory("post", ["telegram"]), "telegram");
  assert.equal(scheduleContentCategory("post", ["threads"]), "threads");
});

test("пост с несколькими или неподходящими площадками остаётся нейтральным", () => {
  assert.equal(scheduleContentCategory("post", ["telegram", "threads"]), null);
  assert.equal(scheduleContentCategory("post", ["telegram", "vk"]), null);
  assert.equal(scheduleContentCategory("post", ["instagram"]), null);
  assert.equal(scheduleContentCategory("post", ["vk"]), null);
  assert.equal(scheduleContentCategory("post", []), null);
});

test("stories не определяются без однозначного признака", () => {
  for (const platforms of [["instagram"], ["instagram", "vk"], ["threads"], []]) {
    assert.notEqual(scheduleContentCategory("post", platforms), "stories");
  }
  assert.equal(scheduleContentCategory("post", ["instagram"]), null);
});

test("бейдж категории скрывается только при совпадении с названием слота", () => {
  assert.deepEqual(scheduleCategoryBadge("Карусель", "carousel", "carousel", "Карусель"), { label: undefined, show: false });
  assert.deepEqual(scheduleCategoryBadge("Эстетический ролик", "video", "video", "Видео"), { label: undefined, show: true });
  assert.deepEqual(scheduleCategoryBadge("Пост в Threads", "post", "threads", "Пост"), { label: "Пост", show: true });
  assert.deepEqual(scheduleCategoryBadge("Пост", "post", null, "Пост"), { label: "Пост", show: false });
});

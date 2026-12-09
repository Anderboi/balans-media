import assert from "node:assert/strict";
import test from "node:test";
import {
  contentCategories, contentCategoryFor, contentCategoryMeta, neutralContentCategoryMeta,
} from "../src/components/ui/content-type.ts";

test("все визуальные категории имеют подпись и полные статические классы", () => {
  assert.deepEqual([...contentCategories], ["video", "stories", "article", "telegram", "threads", "carousel"]);
  assert.deepEqual(
    contentCategories.map((category) => contentCategoryMeta[category].label),
    ["Видео", "Stories", "Статья", "Telegram", "Threads", "Карусель"],
  );
  for (const category of contentCategories) {
    assert.equal(
      contentCategoryMeta[category].className,
      `bg-content-${category} text-content-${category}-foreground`,
    );
  }
});

test("неизвестная категория получает нейтральное обозначение", () => {
  assert.equal(contentCategoryFor("post"), undefined);
  assert.equal(contentCategoryFor("unknown"), undefined);
  assert.equal(contentCategoryFor("video"), contentCategoryMeta.video);
  assert.equal(neutralContentCategoryMeta.label, "Контент");
  assert.equal(neutralContentCategoryMeta.className, "bg-muted text-foreground");
});

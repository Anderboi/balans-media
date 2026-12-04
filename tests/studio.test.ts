import assert from "node:assert/strict";
import test from "node:test";
import { getSchema } from "@tiptap/core";
import { articleExtensions, isArticleImage } from "../src/lib/article-extensions.ts";
import { documentFromNote, saveItemSchema, saveVariantSchema } from "../src/lib/studio.ts";

const id = "95a95e3c-7eff-4814-9de2-56378f5ac541";

test("из идеи получается валидный документ Tiptap без интерпретации HTML", () => {
  const note = "<strong>Свет</strong>\r\n\r\nОкно";
  const node = getSchema(articleExtensions).nodeFromJSON(documentFromNote(note));
  node.check();
  assert.equal(node.childCount, 3);
  assert.equal(node.child(0).textContent, "<strong>Свет</strong>");
  assert.equal(node.child(1).textContent, "");
  assert.equal(node.child(2).textContent, "Окно");
});

test("статья и пост используют разные полезные данные", () => {
  const common = { id, title: "Свет", status: "draft", revision: 0 };
  assert.equal(saveItemSchema.safeParse({ ...common, format: "article", document: documentFromNote("") }).success, true);
  assert.equal(saveItemSchema.safeParse({ ...common, format: "article", text: "Текст" }).success, false);
  assert.equal(saveItemSchema.safeParse({ ...common, format: "post", text: "Текст" }).success, true);
});

test("версия принимает идентификатор площадки и контрольную ревизию", () => {
  const base = { itemId: id, platform: "youtube_shorts", revision: 1, text: "Текст", hashtags: "#свет" };
  assert.equal(saveVariantSchema.safeParse(base).success, true);
  assert.equal(saveVariantSchema.safeParse({ ...base, revision: -1 }).success, false);
  assert.equal(saveVariantSchema.safeParse({ ...base, platform: "https://example.com" }).success, false);
});

test("изображения статьи принимают HTTPS без учётных данных", () => {
  assert.equal(isArticleImage("https://example.com/image.jpg"), true);
  assert.equal(isArticleImage("http://example.com/image.jpg"), false);
  assert.equal(isArticleImage("https://user@example.com/image.jpg"), false);
  assert.equal(isArticleImage("data:image/png;base64,AAAA"), false);
});

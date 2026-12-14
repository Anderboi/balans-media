import assert from "node:assert/strict";
import test from "node:test";
import { createItemSchema, saveItemSchema } from "../src/lib/studio.ts";
import {
  conflictMessage, materialUpdateFields, networkMessage, permissionMessage, saveFailureMessage,
  serverMessage, validationErrorMessage, validationMessageDefault,
} from "../src/lib/studio-save.ts";

const id = "11111111-1111-4111-8111-111111111111";
const video = {
  id, title: "Interior Showcase 01", revision: 4, status: "ready" as const,
  format: "video" as const, sourceUrl: null,
};

test("a new video can be ready without an external link", () => {
  const input = { id, title: "Ролик с другого устройства", format: "video", status: "ready", sourceUrl: null,
    packageId: null, ideaId: null };
  assert.deepEqual(createItemSchema.parse(input), input);
  assert.equal(createItemSchema.safeParse({ ...input, status: "unknown" }).success, false);
});

test("a ready video with an empty external link passes the card schema", () => {
  const parsed = saveItemSchema.safeParse(video);
  assert.equal(parsed.success, true);
  if (parsed.success && parsed.data.format === "video") assert.equal(parsed.data.sourceUrl, null);
  assert.equal(saveItemSchema.safeParse({ ...video, sourceUrl: "https://example.org/final.mp4" }).success, true);
  assert.equal(saveItemSchema.safeParse({ ...video, status: "draft" }).success, true);
});

test("Windows paths are saved as references without changing the montage", () => {
  const path = "D:\\Готовые видео\\Миракс 01.mp4";
  for (const format of ["video", "carousel"]) {
    const sourceUrl = '"' + path + '"';
    const item = createItemSchema.parse({ id, title: "Миракс", format, ideaId: null, packageId: null, sourceUrl });
    assert.equal("sourceUrl" in item && item.sourceUrl, path);
    const edit = saveItemSchema.parse({ ...video, format, slides: null, sourceUrl });
    assert.equal(materialUpdateFields(edit).source_url, path);
  }
  for (const sourceUrl of ["D:/Видео/01.mp4", "E:\\Фото\\"]) {
    assert.ok(saveItemSchema.safeParse({ ...video, sourceUrl }).success);
  }
  for (const sourceUrl of ["C:relative", "D:/../x", "D:\\a|b", "D:/a\nb", "javascript:alert(1)", "http://example.org"]) {
    assert.equal(saveItemSchema.safeParse({ ...video, sourceUrl }).success, false);
  }
});

test("an invalid external link still fails validation", () => {
  const parsed = saveItemSchema.safeParse({ ...video, sourceUrl: "not-a-link" });
  assert.equal(parsed.success, false);
  if (!parsed.success) assert.equal(validationErrorMessage(parsed.error),
    "Укажите корректную HTTPS-ссылку или полный путь на диске.");
});

test("card updates never include the montage or its output", () => {
  const fields = materialUpdateFields({ ...video });
  assert.equal(fields.source_url, null);
  assert.equal(fields.document, null);
  assert.equal(fields.text_body, "");
  assert.equal(fields.title, "Interior Showcase 01");
  assert.equal(fields.status, "ready");
  assert.equal("video_montage" in fields, false);
  assert.equal("output" in fields, false);
  assert.equal("project" in fields, false);
  assert.equal("revision" in fields, false);
});

test("card updates preserve title, status and source for other formats", () => {
  const article = materialUpdateFields({
    id, title: "Статья", revision: 1, status: "draft", format: "article",
    document: { type: "doc", content: [] }, sourceUrl: null,
  });
  assert.equal(article.document && "type" in article.document ? article.document.type : null, "doc");
  assert.equal(article.text_body, "");
  const post = materialUpdateFields({ id, title: "Пост", revision: 1, status: "ready", format: "post", text: "Текст" });
  assert.equal(post.text_body, "Текст");
  assert.equal(post.document, null);
});

test("database check violations get a useful message without internals", () => {
  const message = saveFailureMessage({ code: "23514", message: "new row violates check constraint content_items_montage_payload_check" });
  assert.match(message, /сохраните монтаж/i);
  assert.doesNotMatch(message, /23514|content_items|SQL|constraint/i);
});

test("revision and uniqueness conflicts do not overwrite newer data", () => {
  assert.equal(saveFailureMessage({ code: "23505" }), conflictMessage);
  assert.equal(saveFailureMessage({ code: "PGRST116" }), conflictMessage);
  assert.match(conflictMessage, /обновите страницу/i);
});

test("permission and session errors are distinct", () => {
  assert.equal(saveFailureMessage({ code: "42501" }), permissionMessage);
  assert.match(saveFailureMessage({ code: "PGRST301" }), /Войдите снова/i);
  assert.match(saveFailureMessage({ code: "PGRST302" }), /Войдите снова/i);
});

test("connection failures are distinguished from server failures", () => {
  for (const code of ["PGRST000", "PGRST001", "PGRST002", "PGRST003", "08006"]) {
    assert.equal(saveFailureMessage({ code }), networkMessage);
  }
  assert.equal(saveFailureMessage({ message: "TypeError: fetch failed" }), networkMessage);
  assert.equal(saveFailureMessage({ code: "XX000", message: "internal" }), serverMessage);
  assert.equal(saveFailureMessage(null), serverMessage);
});

test("validation fallback never exposes Zod details", () => {
  assert.equal(validationErrorMessage({ issues: [{ path: ["unknown"], message: "too small" }] } as never), validationMessageDefault);
});

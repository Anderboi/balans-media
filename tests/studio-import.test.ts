import assert from "node:assert/strict";
import test from "node:test";
import { importArticleDocument } from "../src/lib/article-document.ts";
import { changeSlideOrder, isSlideFile, readImportText } from "../src/lib/studio-import.ts";
import { importMaterialSchema, saveItemSchema } from "../src/lib/studio.ts";

const materialId = "95a95e3c-7eff-4814-9de2-56378f5ac541";
const firstSlide = { id: "abf842e5-b835-44a7-b3d1-c146e2b37b30", fileName: "01.png" };
const secondSlide = { id: "4df69ed7-4c0d-4cae-a520-0ed42fbeacf4", fileName: "02.webp" };

test("Markdown сохраняет структуру статьи, обычный текст оставляет разметку буквальной", () => {
  const imported = importArticleDocument("# Свет\n\n- Лампа\n- Окно", true);
  assert.deepEqual(imported.content?.map((node) => (node as { type: string }).type), ["heading", "bulletList"]);
  const plain = importArticleDocument("# Свет", false);
  assert.deepEqual(plain.content, [{ type: "paragraph", content: [{ type: "text", text: "# Свет" }] }]);
  assert.throws(() => importArticleDocument("![Локальный файл](./photo.jpg)", true));
});

test("файлы UTF-8 и Windows UTF-16 читаются без потери кириллицы", () => {
  assert.equal(readImportText(new TextEncoder().encode("Свет\r\nТень").buffer), "Свет\nТень");
  assert.equal(readImportText(new Uint8Array([0xff, 0xfe, 0x21, 0x04, 0x32, 0x04]).buffer), "Св");
  assert.throws(() => readImportText(new Uint8Array([0x2d, 0, 0x44]).buffer));
});

test("порядок слайдов меняется без смены идентификаторов", () => {
  const original = [firstSlide, secondSlide];
  const reversed = changeSlideOrder(original, 0, 1);
  assert.deepEqual(reversed, [secondSlide, firstSlide]);
  assert.deepEqual(original, [firstSlide, secondSlide]);
  assert.equal(changeSlideOrder(original, 0, -1), original);
  assert.equal(isSlideFile({ name: "01.PNG", type: "image/png", size: 200 }), true);
  assert.equal(isSlideFile({ name: "01.svg", type: "image/svg+xml", size: 200 }), false);
  assert.equal(isSlideFile({ name: "01.jpg", type: "image/jpeg", size: 0 }), false);
});

test("импорт карусели принимает только упорядоченное описание без файлов и дублей", () => {
  const base = { id: materialId, title: "Свет", format: "carousel", packageId: null, ideaId: null, status: "ready" };
  const parsed = importMaterialSchema.parse({ ...base, slides: [{ ...firstSlide, file: "local-only" }, secondSlide] });
  assert.equal(parsed.format, "carousel");
  if (parsed.format === "carousel") assert.deepEqual(parsed.slides, [firstSlide, secondSlide]);
  assert.equal(importMaterialSchema.safeParse({ ...base, slides: [] }).success, false);
  assert.equal(importMaterialSchema.safeParse({ ...base, slides: [firstSlide, firstSlide] }).success, false);
  assert.equal(saveItemSchema.safeParse({ ...base, revision: 1, slides: [secondSlide, firstSlide] }).success, true);
});

import assert from "node:assert/strict";
import test from "node:test";
import { importArticleDocument } from "../src/lib/article-document.ts";
import { driveLinkSchema } from "../src/lib/drive-link.ts";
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
  assert.ok("slides" in parsed);
  assert.deepEqual(parsed.slides, [firstSlide, secondSlide]);
  assert.equal(importMaterialSchema.safeParse({ ...base, slides: [] }).success, false);
  assert.equal(importMaterialSchema.safeParse({ ...base, slides: [firstSlide, firstSlide] }).success, false);
  assert.equal(saveItemSchema.safeParse({ ...base, revision: 1, slides: [secondSlide, firstSlide] }).success, true);
});

test("ссылки на файлы и папки Google принимаются без потери ключа доступа", () => {
  for (const url of [
    "https://drive.google.com/drive/u/1/folders/Folder-1?resourcekey=0-private",
    "https://drive.google.com/file/d/File_1/view?usp=sharing",
    "https://drive.google.com/open?id=File_1",
    "https://docs.google.com/document/d/Doc-1/edit",
  ]) assert.equal(driveLinkSchema.parse(url), url);
  for (const url of [
    "не ссылка", "https://drive.google.com/drive/my-drive", "https://drive.google.com.example.org/file/d/File_1",
    "https://example.org@drive.google.com/file/d/File_1", "https://drive.google.com:8443/file/d/File_1",
  ]) assert.equal(driveLinkSchema.safeParse(url).success, false);
});

test("ссылка создаёт материал только для статьи или карусели с выбранными площадками", () => {
  const base = {
    id: materialId, title: "Свет", status: "ready", packageId: null, ideaId: null,
    sourceUrl: "https://drive.google.com/drive/folders/Folder-1", platforms: ["instagram", "vk"],
  };
  assert.deepEqual(importMaterialSchema.parse({ ...base, format: "carousel" }).platforms, base.platforms);
  assert.equal(importMaterialSchema.safeParse({ ...base, format: "article" }).success, true);
  assert.equal(importMaterialSchema.safeParse({ ...base, format: "post" }).success, false);
  assert.equal(importMaterialSchema.safeParse({ ...base, format: "article", platforms: [] }).success, false);
  assert.equal(importMaterialSchema.safeParse({ ...base, format: "article", platforms: ["vk", "vk"] }).success, false);
  assert.equal(saveItemSchema.safeParse({
    ...base, format: "article", revision: 1, document: { type: "doc" },
  }).success, true);
});


test("video import requires exactly one usable source and preserves the chosen reserve methods", () => {
  const input = {
    id: "9adb8cb0-245d-49cc-96ac-ab37c97aba05", ideaId: null, packageId: null, title: "Готовое видео",
    format: "video", status: "ready", platforms: ["instagram", "vk"],
    publicationMethods: { instagram: "reels", vk: "clips" },
  };
  const localVideoPath = "materialy/videos/Готовый ролик.MP4";
  assert.deepEqual(importMaterialSchema.parse({ ...input, localVideoPath }), { ...input, localVideoPath });
  const sourceUrl = "https://example.org/video.mp4";
  assert.ok(importMaterialSchema.safeParse({ ...input, sourceUrl }).success);
  assert.ok(importMaterialSchema.safeParse({ ...input, sourceUrl: "D:/Видео/01.mp4" }).success);
  assert.equal(importMaterialSchema.safeParse(input).success, false);
  assert.equal(importMaterialSchema.safeParse({ ...input, sourceUrl, localVideoPath }).success, false);
  for (const value of ["../video.mp4", "C:/video.mp4", "file:///video.mp4", "/video.mp4", "folder\\video.mp4", "folder/video.pdf"]) {
    assert.equal(importMaterialSchema.safeParse({ ...input, localVideoPath: value }).success, false, value);
  }
  assert.equal(importMaterialSchema.safeParse({ ...input, sourceUrl: "file:///video.mp4" }).success, false);
});

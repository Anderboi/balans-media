import assert from "node:assert/strict";
import test from "node:test";
import { contentPath, folderName, isSafeSegment, packageDirectories, relativeSegments, slideFileName } from "../src/lib/file-layout.ts";
import { carouselDocumentSchema, studioPackageFolder } from "../src/lib/studio.ts";

const id = "abf842e5-b835-44a7-b3d1-c146e2b37b30";

test("название папки учитывает Windows, кириллицу и UUID", () => {
  const name = folderName(" Свет: кухня / вариант? ", id);
  assert.equal(name, "свет-кухня-вариант--abf842e5b83544a7");
  assert.equal(isSafeSegment(name), true);
  assert.notEqual(name, folderName("Свет: кухня / вариант?", "4df69ed7-4c0d-4cae-a520-0ed42fbeacf4"));
  assert.equal(studioPackageFolder({ id, title: "Изменили название", folder_name: name }), name);
  assert.equal(isSafeSegment(folderName("CON", id)), true);
  assert.deepEqual(packageDirectories, ["articles", "carousels", "videos", "posts"]);
});

test("путь пересобирается относительно выбранного корня", () => {
  const folder = folderName("Кухня", id);
  const file = slideFileName("01 - Свет.PNG", id);
  const path = [...contentPath(folder, "carousels"), file];
  assert.deepEqual(relativeSegments(path.join("/")), path);
  assert.deepEqual(contentPath(null, "articles"), ["materialy", "articles"]);
  for (const invalid of ["../outside.png", "/absolute.png", "C:/secret", "dir//file.png", "dir\\file.png", "NUL.png", "COM¹.txt", "dir./photo.png"]) {
    assert.equal(relativeSegments(invalid), null, invalid);
  }
});

test("старые карусели читаются, новые сохраняют относительные пути", () => {
  const slide = { id, fileName: "01.png" };
  const original = { type: "carousel", slides: [slide] };
  assert.deepEqual(carouselDocumentSchema.parse(original), original);
  const linked = { type: "carousel", slides: [{ ...slide, relativePath: "pakety/свет/carousels/01.png" }] };
  assert.deepEqual(carouselDocumentSchema.parse(linked), linked);
  assert.equal(carouselDocumentSchema.safeParse({ type: "carousel", slides: [{ ...slide, relativePath: "../01.png" }] }).success, false);
});

import assert from "node:assert/strict";
import test from "node:test";
import { editLibraryItemSchema } from "../src/lib/studio.ts";
import { defaultFilters, libraryResults, libraryStatus, groupLibraryItems, publicationProgress, type StudioRelease } from "../src/lib/studio-library.ts";

const base = { platform_key: "vk", platform: { label: "VK" }, scheduled_on: null, published_on: null };
const released = { ...base, status: "published", published_on: "2026-12-14" } as const;
const scheduled = { ...base, status: "scheduled", scheduled_on: "2026-12-17", scheduled_time: "19:00:00", publication_method: "clips" } as const;
const item = (id: string, status: "draft" | "ready", ...rows: StudioRelease[]) => ({
  id, status, title: id, package_id: null, format: "video" as const, revision: 0, ...publicationProgress(rows),
});

test("пустой план и частичная публикация сохраняют рабочий статус", () => {
  const draft = item("draft", "draft");
  const ready = item("ready", "ready");
  const partial = item("partial", "ready", released, released, scheduled);
  const repeat = item("repeat", "draft", released, { ...base, status: "reserve" });
  assert.deepEqual(groupLibraryItems([draft, ready, partial, repeat]),
    { draft: [draft, repeat], ready: [ready, partial], published: [] });
  assert.equal(partial.published, 2);
  assert.equal(partial.total, 3);
});

test("план объединяет площадки по дате и времени и исключает архив и резерв", () => {
  const result = publicationProgress([
    { ...scheduled, scheduled_on: "2026-12-18", scheduled_time: null, publication_method: null },
    scheduled,
    { ...scheduled, platform_key: "instagram", publication_method: "reels" },
    { ...scheduled, platform_key: "tiktok", publication_method: "video" },
    { ...scheduled, scheduled_time: "09:00:00", platform_key: "instagram", publication_method: "stories" },
    { ...released, scheduled_on: "2026-12-14" },
    { ...base, status: "reserve" },
  ]);
  assert.deepEqual(result.schedule, [
    { date: "2026-12-17", time: "09:00", platforms: ["Instagram Stories"] },
    { date: "2026-12-17", time: "19:00", platforms: ["VK Клипы", "Instagram Reels", "TikTok Video"] },
    { date: "2026-12-18", time: "", platforms: ["VK"] },
  ]);
  assert.equal(result.published, 1);
  assert.deepEqual(publicationProgress([released, { ...base, status: "reserve" }]).schedule, []);
});

test("после последнего выпуска материал виден только в опубликованных по дате последнего выхода", () => {
  const earlier = { ...released, published_on: "2026-12-10" };
  const older = item("older", "draft", earlier);
  const latest = item("latest", "ready", earlier, released, earlier);
  assert.deepEqual(groupLibraryItems([older, latest]), { draft: [], ready: [], published: [latest, older] });
  assert.equal(latest.status, "ready");
  assert.equal(latest.lastPublished, "2026-12-14");
});

test("поиск по названию учитывает формат, пакет, регистр и букву ё", () => {
  const first = { ...item("Светлый клён", "ready"), package_id: "A" };
  const second = { ...item("Светлый клен", "draft"), package_id: "B" };
  const rows = [first, second, item("Дуб", "ready")];
  assert.deepEqual(new Set(libraryResults(rows, "  КЛЕН ", defaultFilters).all), new Set([first, second]));
  assert.deepEqual(libraryResults(rows, "клён", { ...defaultFilters, format: "video", packageId: "B" }).all, [second]);
  assert.deepEqual(libraryResults(rows, "", { ...defaultFilters, format: "post" }).all, []);
});

test("отбор по выпуску сохраняет рабочий статус, резерв и частичный выход", () => {
  const ready = item("Готовый", "ready");
  const draft = item("Черновик", "draft", released, { ...base, status: "reserve" });
  const partial = item("Частично", "ready", scheduled, released);
  const done = item("Вышел", "ready", released);
  const rows = [draft, ready, partial, done];
  assert.equal(libraryStatus(done), "published");
  assert.deepEqual(libraryResults(rows, "", { ...defaultFilters, plan: "scheduled" }).all, [partial]);
  assert.deepEqual(libraryResults(rows, "", { ...defaultFilters, plan: "undated" }).all, [ready]);
  assert.deepEqual(libraryResults(rows, "", { ...defaultFilters, plan: "reserve" }).draft, [draft]);
  const result = libraryResults(rows, "", { ...defaultFilters, plan: "partial" });
  assert.deepEqual(result.ready, [partial]);
  assert.deepEqual(result.draft, [draft]);
  assert.equal(result.published.length, 0);
  assert.deepEqual(draft.history.map(row => row.status), ["published", "reserve"]);
});

test("сортировка не меняет входной массив и учитывает фактическую дату изменения", () => {
  const a = { ...item("Б", "draft"), updated_at: "2026-12-02T10:00:00Z" };
  const b = { ...item("А", "draft"), updated_at: "2026-12-01T10:00:00Z" };
  const data = [b, a];
  assert.deepEqual(libraryResults(data, "", defaultFilters).all, [a, b]);
  assert.deepEqual(libraryResults(data, "", { ...defaultFilters, order: "oldest" }).draft, [b, a]);
  assert.deepEqual(libraryResults(data, "", { ...defaultFilters, order: "title" }).all, [b, a]);
  assert.deepEqual(data, [b, a]);
});

test("изменения из списка требуют ревизию и не затрагивают содержимое редактора", () => {
  const target = { id: "22222222-2222-4222-8222-222222222222", revision: 2 };
  const rename = { ...target, kind: "rename", title: "  Свет  " };
  assert.deepEqual(editLibraryItemSchema.parse({ ...rename, document: {}, packageId: null }),
    { ...rename, title: "Свет" });
  assert.ok(!editLibraryItemSchema.safeParse({ ...rename, title: "  " }).success);
  assert.ok(!editLibraryItemSchema.safeParse({ ...rename, revision: -1 }).success);
  const move = { ...target, kind: "package", packageId: null };
  assert.ok(!editLibraryItemSchema.safeParse(move).success);
  assert.ok(editLibraryItemSchema.safeParse({ ...move, previousPackageId: target.id }).success);
});

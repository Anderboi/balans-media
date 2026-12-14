import assert from "node:assert/strict";
import test from "node:test";
import { groupLibraryItems, publicationProgress, type StudioRelease } from "../src/lib/studio-library.ts";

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

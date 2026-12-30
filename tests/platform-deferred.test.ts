import { test } from "node:test";
import assert from "node:assert/strict";
import { publicationRequest } from "../src/lib/publications.ts";
import { defaultFilters, libraryResults, libraryStatus, publicationProgress } from "../src/lib/studio-library.ts";
import { inReserve } from "../src/lib/schedule-preview.ts";

const key = {
  itemId: "e12fa18a-392d-4971-a465-d80aa0020b55", id: "4b522729-8e49-4c8e-9593-097633e13015",
  revision: 1, platformKey: "telegram",
};
const release = {
  id: key.id, item_id: key.itemId, platform_key: "telegram", platform: { label: "Telegram" },
  status: "scheduled", scheduled_on: "2026-12-31", published_on: null, published_url: null,
  revision: 1, platform_deferred: true,
} as const;

test("platform queue requires a dated plan or an existing release revision", () => {
  const plan = { ...key, kind: "plan", date: release.scheduled_on, platformDeferred: true };
  assert.equal(publicationRequest.safeParse(plan).success, true);
  assert.equal(publicationRequest.safeParse({ ...plan, date: null }).success, false);
  const toggle = { ...key, kind: "deferred", enabled: false };
  assert.equal(publicationRequest.safeParse(toggle).success, true);
  assert.equal(publicationRequest.safeParse({ ...toggle, revision: null }).success, false);
  assert.equal(publicationRequest.safeParse({ ...toggle, enabled: "true" }).success, false);
});

test("only the selected release is deferred and the material stays out of the archive", () => {
  const vk = { ...release, platform_key: "vk", platform: { label: "VK" }, platform_deferred: false };
  const progress = publicationProgress([release, vk, { ...vk, status: "published", published_on: "2026-12-29" }]);
  assert.deepEqual(progress.schedule[0].deferred, ["Telegram"]);
  assert.deepEqual(progress.schedule[0].platforms, ["Telegram", "VK"]);
  assert.equal(progress.published, 1);
  const item = { ...progress, id: key.itemId, status: "ready" as const, title: "Пост", format: "post" as const, package_id: null, revision: 1 };
  assert.equal(libraryStatus(item), "ready");
  const reserve = inReserve(release);
  assert.equal(reserve.platform_deferred, false);
  const other = { ...item, id: key.id, ...publicationProgress([reserve]) };
  assert.deepEqual(libraryResults([item, other], "", { ...defaultFilters, plan: "deferred" }).all, [item]);
});

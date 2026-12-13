import assert from "node:assert/strict";
import test from "node:test";
import { previewSchedule } from "../src/lib/schedule-preview.ts";
import { readinessSchema } from "../src/lib/studio.ts";
import type { PublicationEntry } from "../src/lib/publications.ts";

const release: PublicationEntry = {
  id: "first", item_id: "item", revision: 2, platform_key: "vk", publication_method: "clips",
  scheduled_on: "2026-12-14", schedule_slot: "mon-video", scheduled_time: "19:00",
  status: "scheduled", is_pinned: true, published_on: null, published_url: null,
  material: { title: "Ролик", format: "video" }, platform: { label: "VK" },
};
const other = { ...release, id: "second", is_pinned: false };
const entries = [release, other];

test("pin and unpin leave confirmed revisions intact for rollback", () => {
  for (const row of entries) {
    const next = previewSchedule(entries, { kind: "pin", release: row, pinned: !row.is_pinned });
    const changed = next[entries.indexOf(row)];
    assert.equal(changed.is_pinned, !row.is_pinned);
    assert.equal(changed.revision, 2);
    assert.equal(next[1 - entries.indexOf(row)], entries[1 - entries.indexOf(row)]);
  }
  assert.equal(previewSchedule(entries), entries);
  assert.equal(release.is_pinned, true);
});

test("reserve preview clears the entire placement and pin for every selected release", () => {
  const next = previewSchedule(entries, { kind: "reserve", releases: entries });
  for (const row of next) {
    assert.equal(row.status, "reserve");
    assert.equal(row.scheduled_on, null);
    assert.equal(row.schedule_slot, null);
    assert.equal(row.scheduled_time, null);
    assert.equal(row.is_pinned, false);
    assert.equal(row.publication_method, "clips");
  }
  assert.equal(release.schedule_slot, "mon-video");
  assert.equal(release.is_pinned, true);
});

test("a stale, missing or published release cancels the entire group preview", () => {
  const refreshed: PublicationEntry[][] = [[other], [{ ...release, revision: 3 }, other],
    [{ ...release, status: "published" }, other]];
  for (const rows of refreshed) {
    assert.equal(previewSchedule(rows, { kind: "reserve", releases: entries }), rows);
  }
});

test("readiness only accepts a versioned status change without draft fields", () => {
  const change = { id: "e9ecedfa-77a9-4187-889e-456e452ee894", revision: 0, status: "ready" };
  assert.equal(readinessSchema.safeParse(change).success, true);
  for (const invalid of [{ title: "draft" }, { revision: -1 }, { status: "published" }]) {
    assert.equal(readinessSchema.safeParse({ ...change, ...invalid }).success, false);
  }
});

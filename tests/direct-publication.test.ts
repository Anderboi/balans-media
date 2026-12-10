import assert from "node:assert/strict";
import test from "node:test";
import { directPublicationRequest } from "../src/lib/direct-publication.ts";
import { defaultSchedule } from "../src/lib/schedule-template.ts";
import { slotCompletion } from "../src/lib/schedule-completion.ts";
import type { PublicationEntry } from "../src/lib/publications.ts";

const target = { platformKey: "instagram", method: "reels" };
const input = { requestId: "9adb8cb0-245d-49cc-96ac-ab37c97aba05", publishedOn: "2026-12-07",
  format: "video", slot: null, targets: [target] };

test("direct registration accepts one or several published targets and individual optional URLs", () => {
  assert.ok(directPublicationRequest.safeParse(input).success);
  assert.ok(directPublicationRequest.safeParse({ ...input, targets: [target,
    { platformKey: "vk", method: "clips", url: "https://vk.com/example" },
    { platformKey: "tiktok", method: "video", url: null }] }).success);
});

test("direct registration rejects incompatible or duplicate targets, invalid links and client workspace", () => {
  for (const patch of [{ workspaceId: input.requestId }, { format: "article" }, { targets: [target, target] },
    { targets: [{ ...target, url: "javascript:void(0)" }] }, { publishedOn: "2026-02-30" }]) {
    assert.equal(directPublicationRequest.safeParse({ ...input, ...patch }).success, false);
  }
});

test("only the slot-bound published release counts toward weekly completion", () => {
  const slot = defaultSchedule.find((s) => s.id === "mon-video")!;
  const entry: PublicationEntry = { id: input.requestId, item_id: input.requestId, status: "published",
    platform_key: "instagram", publication_method: "reels", revision: 0, scheduled_on: input.publishedOn,
    schedule_slot: slot.id, published_on: input.publishedOn, published_url: null,
    material: { title: slot.title, format: "video" }, platform: { label: "Instagram" } };
  const outside = { ...entry, schedule_slot: null, scheduled_on: null, platform_key: "vk" };
  assert.deepEqual(slotCompletion(slot, input.publishedOn, [outside]).assignedPlatforms, []);
  assert.deepEqual(slotCompletion(slot, input.publishedOn, [entry, outside]).assignedPlatforms, ["instagram"]);
});

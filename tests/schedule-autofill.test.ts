import assert from "node:assert/strict";
import test from "node:test";
import { planScheduleAutofill } from "../src/lib/schedule-autofill.ts";
import type { PublicationEntry } from "../src/lib/publications.ts";
import type { ScheduleSlot } from "../src/lib/schedule-template.ts";

const week = "2026-12-14";
function slot(id: string, day: number, platforms: string[], method?: "reels" | "stories"): ScheduleSlot {
  return { id, day, title: id, description: "", time: "19:00", format: "video", platforms,
    targets: method ? platforms.map((platformKey) => ({ platformKey, method })) : undefined };
}
function release(id: string, itemId: string, platform: string, changes: Partial<PublicationEntry> = {}): PublicationEntry {
  return {
    id, item_id: itemId, platform_key: platform, revision: 2, status: "reserve",
    scheduled_on: null, published_on: null, published_url: null,
    created_at: "2026-12-01T00:00:00Z",
    material: { title: itemId, format: "video", status: "ready" }, platform: { label: platform }, ...changes,
  };
}

test("autofill uses the same material on free platforms of a partial slot and skips drafts and past days", () => {
  const slots = [slot("monday", 0, ["instagram"]), slot("tuesday", 1, ["instagram", "vk", "tiktok"])];
  const entries = [
    release("ig-published", "same", "instagram", { status: "published", scheduled_on: "2026-12-15", schedule_slot: "tuesday" }),
    release("tik-scheduled", "other", "tiktok", { status: "scheduled", scheduled_on: "2026-12-15", schedule_slot: "tuesday" }),
    release("a", "earlier", "vk", { created_at: "2026-11-01T00:00:00Z" }),
    release("b", "same", "vk"),
    release("c", "draft", "tiktok", { material: { title: "draft", format: "video", status: "draft" } }),
    release("d", "not-used", "instagram"),
  ];
  const proposal = planScheduleAutofill(week, "2026-12-15", slots, entries);
  assert.deepEqual(proposal.assignments.map(({ id, date, slot, revision }) => [id, date, slot, revision]),
    [["b", "2026-12-15", "tuesday", 2]]);
  assert.equal(proposal.remainingReady, 2);
  assert.equal(proposal.drafts, 1);
  assert.deepEqual(planScheduleAutofill(week, "2026-12-15", [...slots].reverse(), [...entries].reverse()), proposal);
});

test("autofill finds a swap when an earlier generic slot can use a different release", () => {
  const slots = [slot("any", 0, ["instagram"]), slot("only-reels", 1, ["instagram"], "reels")];
  const entries = [
    release("a", "A", "instagram", { publication_method: "reels" }),
    release("b", "B", "instagram", { publication_method: "stories" }),
  ];
  assert.deepEqual(planScheduleAutofill(week, week, slots, entries).assignments.map(({ id, slot }) => [id, slot]),
    [["b", "any"], ["a", "only-reels"]]);
});

test("autofill prefers one material on two platforms over two unrelated releases", () => {
  const entries = [release("a", "first", "instagram"), release("b", "multi", "instagram"), release("c", "multi", "vk")];
  const proposal = planScheduleAutofill(week, week, [slot("video", 0, ["instagram", "vk"])], entries);
  assert.deepEqual(proposal.assignments.map(({ id }) => id), ["b", "c"]);
});

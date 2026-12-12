import assert from "node:assert/strict";
import test from "node:test";
import {
  assignedAutofillPositions, autofillAssignments, exceedsDailyLimit, autofillChoices, canDropAutofillRelease, editAutofillSelection, initialAutofillSelection, planScheduleAutofill,
  type AutofillPreview,
} from "../src/lib/schedule-autofill.ts";
import type { PublicationEntry } from "../src/lib/publications.ts";
import type { ScheduleSlot } from "../src/lib/schedule-template.ts";

const week = "2026-12-14";
function plannedAssignments(proposal: Omit<AutofillPreview, "templateRevision">) {
  return autofillAssignments({ ...proposal, templateRevision: 1 }, initialAutofillSelection(proposal.positions));
}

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
  assert.deepEqual(plannedAssignments(proposal).map(({ id, date, slot, revision }) => [id, date, slot, revision]),
    [["b", "2026-12-15", "tuesday", 2]]);
  assert.equal(proposal.readyCount - plannedAssignments(proposal).length, 2);
  assert.deepEqual(proposal.positions.map(({ id, candidateIds }) => [id, candidateIds]),
    [["tuesday:vk", ["b", "a"]]]);
  assert.equal(proposal.drafts, 1);
  assert.deepEqual(planScheduleAutofill(week, "2026-12-15", [...slots].reverse(), [...entries].reverse()), proposal);
});

test("autofill finds a swap when an earlier generic slot can use a different release", () => {
  const slots = [slot("any", 0, ["instagram"]), slot("only-reels", 1, ["instagram"], "reels")];
  const entries = [
    release("a", "A", "instagram", { publication_method: "reels" }),
    release("b", "B", "instagram", { publication_method: "stories" }),
  ];
  assert.deepEqual(plannedAssignments(planScheduleAutofill(week, week, slots, entries)).map(({ id, slot }) => [id, slot]),
    [["b", "any"], ["a", "only-reels"]]);
});

test("autofill prefers one material on two platforms over two unrelated releases", () => {
  const entries = [release("a", "first", "instagram"), release("b", "multi", "instagram"), release("c", "multi", "vk")];
  const proposal = planScheduleAutofill(week, week, [slot("video", 0, ["instagram", "vk"])], entries);
  assert.deepEqual(plannedAssignments(proposal).map(({ id }) => id), ["b", "c"]);
});

test("edited autofill swaps compatible positions, removes a single platform and applies only the final selections", () => {
  const slots = [slot("monday", 0, ["instagram", "vk"]), slot("tuesday", 1, ["instagram"]), slot("friday", 4, ["instagram"])];
  const entries = [release("a", "A", "instagram"), release("b", "A", "vk"), release("c", "B", "instagram")];
  const preview = { ...planScheduleAutofill(week, week, slots, entries), templateRevision: 1 };
  const [monday, vk, tuesday, friday] = preview.positions;
  const initial = initialAutofillSelection(preview.positions);
  assert.equal(initial[friday.id], undefined);

  assert.equal(canDropAutofillRelease(monday, initial, tuesday, "c"), true);
  assert.equal(canDropAutofillRelease(vk, initial, monday, "a"), false);
  assert.equal(canDropAutofillRelease(friday, initial, monday, "a"), true);
  const swapped = editAutofillSelection(preview.positions, initial, monday, "c");
  assert.deepEqual(autofillAssignments(preview, swapped).map(({ id, slot }) => [id, slot]),
    [["c", "monday"], ["b", "monday"], ["a", "tuesday"]]);

  const removed = editAutofillSelection(preview.positions, swapped, vk, "");
  const moved = editAutofillSelection(preview.positions, removed, friday, "c");
  assert.deepEqual(autofillAssignments(preview, moved), [
    { id: "a", revision: 2, date: "2026-12-15", slot: "tuesday" },
    { id: "c", revision: 2, date: "2026-12-18", slot: "friday" },
  ]);
  assert.equal(initial[vk.id], "b");
  assert.equal(initial[monday.id], "a");
});

test("edited autofill offers unassigned alternatives and protects a more specific slot during a swap", () => {
  const slots = [slot("any", 0, ["instagram"]), slot("only-reels", 1, ["instagram"], "reels")];
  const entries = [
    release("a", "A", "instagram", { publication_method: "reels" }),
    release("b", "B", "instagram", { publication_method: "stories" }),
    release("c", "C", "instagram", { publication_method: "stories" }),
  ];
  const { positions } = planScheduleAutofill(week, week, slots, entries);
  const [generic, reels] = positions;
  const initial = initialAutofillSelection(positions);
  assert.equal(initial[generic.id], "b");
  assert.equal(initial[reels.id], "a");
  assert.deepEqual(autofillChoices(generic, initial, assignedAutofillPositions(positions, initial)).map(({ id }) => id), ["b", "c"]);
  assert.equal(canDropAutofillRelease(generic, initial, reels, "a"), false);
  assert.equal(editAutofillSelection(positions, initial, generic, "a"), initial);
  assert.equal(editAutofillSelection(positions, initial, reels, "c"), initial);
  assert.equal(editAutofillSelection(positions, initial, generic, "c")[generic.id], "c");

  const cleared = editAutofillSelection(positions, initial, generic, "");
  const moved = editAutofillSelection(positions, cleared, generic, "a");
  assert.equal(moved[generic.id], "a");
  assert.equal(moved[reels.id], undefined);
});

test("autofill preserves the pinned position and proposes the free platform next to it", () => {
  const slots = [slot("monday", 0, ["instagram", "vk"]), slot("tuesday", 1, ["instagram"])];
  const entries = [
    release("pinned", "same", "instagram", { is_pinned: true, status: "scheduled", scheduled_on: week, schedule_slot: "monday" }),
    release("other-week", "elsewhere", "instagram", { is_pinned: true, status: "scheduled", scheduled_on: "2026-12-21" }),
    release("sibling", "same", "vk"),
    release("alternative", "other", "instagram"),
  ];
  const preview = planScheduleAutofill(week, week, slots, entries);
  assert.equal(preview.pinnedCount, 1);
  assert.deepEqual(plannedAssignments(preview).map(({ id, slot }) => [id, slot]),
    [["sibling", "monday"], ["alternative", "tuesday"]]);
});

test("redistribution frees a generic slot for reserve without losing a scheduled release", () => {
  const slots = [slot("any", 0, ["instagram"]), slot("only-reels", 1, ["instagram"], "reels")];
  const current = release("a", "A", "instagram", { publication_method: "reels", status: "scheduled",
    scheduled_on: week, schedule_slot: "any", scheduled_time: "19:00:00" });
  const reserve = release("b", "B", "instagram", { publication_method: "stories" });
  assert.deepEqual(plannedAssignments(planScheduleAutofill(week, week, slots, [current, reserve])), []);
  const plan = planScheduleAutofill(week, week, slots, [current, reserve], true);
  assert.deepEqual(plannedAssignments(plan), [
    { id: "b", revision: 2, date: week, slot: "any" },
    { id: "a", revision: 2, date: "2026-12-15", slot: "only-reels", from_date: week, from_slot: "any" },
  ]);
  assert.deepEqual(planScheduleAutofill(week, week, [...slots].reverse(), [reserve, current], true), plan);
  for (const fixed of [{ ...current, is_pinned: true }, { ...current, status: "published" as const }]) {
    assert.deepEqual(plannedAssignments(planScheduleAutofill(week, week, slots, [fixed, reserve], true)), []);
  }
});

test("redistribution closes early gaps, preserves past days and omits unchanged positions", () => {
  const slots = [slot("mon", 0, ["vk"]), slot("fri", 4, ["vk"])];
  const fri = release("a", "A", "vk", { status: "scheduled", scheduled_on: "2026-12-18",
    schedule_slot: "fri", scheduled_time: "19:00:00" });
  const plan = planScheduleAutofill(week, week, slots, [fri], true);
  assert.deepEqual(plannedAssignments(plan).map(({ slot }) => slot), ["mon"]);
  assert.deepEqual(plannedAssignments(planScheduleAutofill(week, "2026-12-15", slots, [fri], true)), []);
  const filled = planScheduleAutofill(week, week, slots, [fri, release("b", "B", "vk")], true);
  assert.deepEqual(plannedAssignments(filled).map(({ id }) => id), ["b"]);
});

test("daily limit is per platform, includes existing bookings and checks preview edits", () => {
  const slots = [slot("am", 0, ["vk", "instagram"]), slot("pm", 0, ["vk"]), slot("next", 1, ["vk"])];
  const entries = [release("a", "A", "vk"), release("b", "B", "vk"), release("c", "C", "instagram")];
  const plan = planScheduleAutofill(week, week, slots, entries, false, [], false, 1);
  const selected = initialAutofillSelection(plan.positions);
  assert.equal(exceedsDailyLimit(plan.positions, selected), false);
  assert.equal(plannedAssignments(plan).length, 3);
  assert.equal(exceedsDailyLimit(plan.positions, { ...selected, "pm:vk": selected["next:vk"], "next:vk": undefined }), true);
  const full = planScheduleAutofill(week, week, slots, [...entries, release("d", "D", "vk", {
    status: "published", published_on: week,
  })], true, [], false, 1);
  assert.deepEqual(plannedAssignments(full).map(({ id, slot }) => [id, slot]), [["c", "am"], ["a", "next"]]);
});

test("range uses each week's slot version and distinct keys even with repeated IDs", () => {
  const first = slot("mon", 0, ["vk"]);
  const next = { ...first, time: "17:30" };
  const future = release("a", "A", "vk", { status: "scheduled", scheduled_on: "2026-12-21",
    schedule_slot: "mon", scheduled_time: "17:30:00" });
  const plan = planScheduleAutofill(week, week, [first], [future], true, [[next]]);
  assert.equal(new Set(plan.positions.map(({ id }) => id)).size, 2);
  assert.deepEqual(plan.positions.map(({ time }) => time), ["19:00", "17:30"]);
  assert.equal(plannedAssignments(plan)[0].from_date, "2026-12-21");
  assert.equal(plannedAssignments(plan)[0].date, week);
  assert.equal(plannedAssignments(planScheduleAutofill(week, week, [first], [{ ...future, is_pinned: true }], true, [[next]])).length, 0);
});

test("missed mode skips pins, reserve, drafts and occupied positions and leaves unplaced releases alone", () => {
  const first = slot("mon", 0, ["vk"]);
  const past = release("a", "A", "vk", { status: "scheduled", scheduled_on: "2026-12-07",
    schedule_slot: "mon", scheduled_time: "19:00:00" });
  const entries = [past, { ...past, id: "b", is_pinned: true }, release("c", "C", "vk"),
    { ...past, id: "d", scheduled_on: week }, { ...past, id: "e", material: { ...past.material, status: "draft" as const } }];
  const plan = planScheduleAutofill(week, week, [first], entries, false, [[first]], true);
  assert.equal(plan.missedCount, 3);
  assert.equal(plan.pinnedCount, 1);
  assert.deepEqual(plannedAssignments(plan), [{ id: "a", revision: 2, date: "2026-12-21", slot: "mon", from_date: "2026-12-07", from_slot: "mon" }]);
  assert.deepEqual(plannedAssignments(planScheduleAutofill(week, week, [first], entries, false, [], true)), []);
});

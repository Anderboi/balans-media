import assert from "node:assert/strict";
import test from "node:test";
import { agendaGroups, buildToday, forecastWeeks, todayAgenda } from "../src/lib/today.ts";
import type { PublicationEntry } from "../src/lib/publications.ts";
import type { ScheduleSlot } from "../src/lib/schedule-template.ts";

const date = "2026-12-14";
const video: ScheduleSlot = {
  id: "video", title: "Интерьер", day: 0, time: "19:00", format: "video", description: "", platforms: ["vk"],
};
function release(id: string, overrides: Partial<PublicationEntry> = {}): PublicationEntry {
  return { id, item_id: id, status: "reserve", revision: 0, scheduled_on: null, published_on: null,
    published_url: null, platform_key: "vk", platform: { label: "VK" },
    material: { title: id, format: "video", status: "ready" }, ...overrides };
}
const scheduled = { status: "scheduled", scheduled_on: date, schedule_slot: "video", scheduled_time: "19:00:00" } as const;

test("один блок объединяет площадки, сохраняя разные даты, слоты и материалы", () => {
  const rows = ["vk", "instagram", "tiktok"].map((key) => release(key, { ...scheduled, item_id: "one", platform_key: key }));
  const other = release("next", { ...scheduled, item_id: "one", schedule_slot: "evening" });
  const later = release("later", { ...scheduled, item_id: "one", scheduled_on: "2026-12-15" });
  const separate = release("separate", scheduled);
  assert.deepEqual(agendaGroups([...rows, other, later, separate]), [rows, [other], [later], [separate]]);
  const desk = buildToday("2026-12-16", [...rows, other, later], null, []);
  assert.equal(desk.missedCount, 5);
  assert.equal(desk.missed.length, 5);
});

test("прогноз по форматам учитывает резерв один раз и отличает формат без слотов", () => {
  const post = release("post", { material: { title: "Пост", format: "post", status: "ready" } });
  const draft = release("draft", { material: { title: "Черновик", format: "video", status: "draft" } });
  const desk = buildToday(date, [release("one"), post, draft], [[video], [video]], []);
  const rows = desk.forecast!.byFormat;
  assert.equal(rows[0].format, "video");
  assert.equal(rows[0].ready, 1);
  assert.equal(rows[0].firstGap?.date, "2026-12-21");
  assert.deepEqual(rows[1], { format: "post", planned: false, ready: 1, firstGap: null });
  assert.equal(buildToday(date, [release("one")], [[video], []], []).forecast?.byFormat[0].firstGap, null);
});

test("one ready release covers one day, not a second occurrence of the same slot", () => {
  const desk = buildToday(date, [release("a"), release("b", { material: { title: "b", format: "video", status: "draft" } })],
    [[video], [video]], []);
  assert.equal(desk.ready, 1);
  assert.equal(desk.reserve, 2);
  assert.equal(desk.forecast?.covered, 7);
  assert.deepEqual(desk.forecast?.needs.map((row) => row.reason), ["reserve", "empty"]);
});

test("partial slot, assigned draft and incompatible method are not counted as ready", () => {
  const template = { ...video, platforms: ["vk", "instagram"] };
  const current = release("a", scheduled);
  const desk = buildToday(date, [current, release("b")], [[template], []], []);
  assert.equal(desk.forecast?.covered, 0);
  assert.equal(desk.forecast?.needs[0].platform, "instagram");
  const draft = release("c", { ...scheduled, material: { title: "c", format: "video", status: "draft" } });
  assert.equal(buildToday(date, [draft], [[video], []], []).forecast?.needs[0].reason, "draft");
  const exact: ScheduleSlot = { ...video, targets: [{ platformKey: "vk", method: "clips" }] };
  assert.equal(buildToday(date, [current], [[exact], []], []).forecast?.needs[0].reason, "blocked");
});

test("rolling two-week forecast applies all three versions and excludes dates outside the window", () => {
  const sunday = "2026-12-13";
  assert.deepEqual(forecastWeeks(sunday), ["2026-12-07", date, "2026-12-21"]);
  const desk = buildToday(sunday, [release("a")], [[video], [video], [{ ...video, day: 5 }, { ...video, id: "last", day: 6 }]], []);
  assert.deepEqual(desk.forecast?.needs.map(({ date }) => date), [date, "2026-12-26"]);
  assert.equal(desk.forecast?.covered, 13);
  assert.equal(buildToday(date, [], [[], []], []).forecast?.covered, null);
});

test("agenda sorts times, separates missed and published, and preserves standalone future releases", () => {
  const desk = buildToday(date, [
    release("late", scheduled), release("early", { ...scheduled, scheduled_time: "09:00" }),
    release("none", { ...scheduled, scheduled_time: null, schedule_slot: null }),
    release("missed", { ...scheduled, scheduled_on: "2026-12-12", is_pinned: true }),
    release("next", { ...scheduled, scheduled_on: "2027-01-01" }),
    release("done", { status: "published", published_on: date }),
  ], null, []);
  assert.deepEqual(desk.today.map(({ id }) => id), ["early", "late", "none"]);
  assert.equal(desk.missedCount, 1);
  assert.equal(desk.upcoming[0].id, "next");
  assert.equal(desk.published.length, 1);
  assert.equal(desk.forecast, null);
});

test("отложенная площадка не входит в ручное подтверждение того же материала", () => {
  const vk = release("vk", { ...scheduled, item_id: "one" });
  const ig = release("ig", { ...scheduled, item_id: "one", platform_key: "instagram", platform_deferred: true });
  const tg = release("tg", { ...scheduled, item_id: "one", platform_key: "telegram" });
  const later = release("later", { ...scheduled, scheduled_time: null });
  const desk = buildToday(date, [later, tg, ig, vk], null, []);
  assert.deepEqual(todayAgenda(desk.today), { next: [tg, vk], later: [[later]], deferred: [[ig]] });
  assert.deepEqual(todayAgenda([ig]), { next: undefined, later: [], deferred: [[ig]] });
  assert.deepEqual(todayAgenda([]), { next: undefined, later: [], deferred: [] });
});

test("счётчики пропусков включают все материалы, а не только три видимых группы", () => {
  const older = ["a", "b", "c", "d"].map((id) => release(id, scheduled));
  const queued = release("ig", { ...scheduled, item_id: "d", platform_key: "instagram", platform_deferred: true });
  const desk = buildToday("2026-12-15", [...older, queued], null, []);
  assert.equal(desk.missedCount, 5);
  assert.equal(desk.missedMaterials, 4);
  assert.equal(desk.missedPlatforms, 2);
  assert.equal(agendaGroups(desk.missed).length, 3);
  assert.ok(desk.missed.includes(queued));
  assert.equal(desk.published.length, 0);
});

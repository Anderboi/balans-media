import test from "node:test";
import assert from "node:assert/strict";
import { scheduleDaysToShow, selectedScheduleDay } from "../src/lib/schedule-display.ts";

const days = Array.from({ length: 7 }, (_, index) => "2026-12-" + (21 + index));

test("На телефоне один день, в списке дни от выбранного, в неделе все семь", () => {
  assert.deepEqual(scheduleDaysToShow(days, days[2], "day", false), [days[2]]);
  assert.deepEqual(scheduleDaysToShow(days, days[2], "list", false), days.slice(2));
  assert.deepEqual(scheduleDaysToShow(days, days[6], "week", false), days);
});

test("Фильтр выбирает ближайший доступный день и учитывает пустую неделю", () => {
  assert.equal(selectedScheduleDay(days, days[2], [days[0], days[4]]), days[4]);
  assert.equal(selectedScheduleDay(days, days[6], [days[0], days[4]]), days[0]);
  assert.equal(selectedScheduleDay(days, days[1], []), days[0]);
});

test("При переносе доступны предыдущие дни без дублирования исходного дня", () => {
  for (const layout of ["day", "list"] as const) {
    const shown = scheduleDaysToShow(days, days[4], layout, true);
    assert.equal(shown[0], days[4]);
    assert.deepEqual(shown.sort(), days);
  }
});

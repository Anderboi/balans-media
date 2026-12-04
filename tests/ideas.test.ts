import assert from "node:assert/strict";
import test from "node:test";
import { importBatchSize, importIdeasSchema, prependIdea, readIdeas } from "../src/lib/ideas.ts";

const firstId = "95a95e3c-7eff-4814-9de2-56378f5ac541";
const secondId = "abf842e5-b835-44a7-b3d1-c146e2b37b30";
const firstDate = new Date("2026-12-04T08:00:00.000Z");
const secondDate = new Date("2026-12-04T09:00:00.000Z");

test("сохраняет идею с кириллицей и убирает пробелы по краям", () => {
  const raw = prependIdea(null, { title: " Свет на кухне ", note: " Северное окно\nLED " }, firstId, firstDate);
  assert.deepEqual(readIdeas(raw), [{
    id: firstId, title: "Свет на кухне", note: "Северное окно\nLED", createdAt: firstDate.toISOString(),
  }]);
});

test("новая идея появляется первой, предыдущая сохраняется", () => {
  const first = prependIdea(null, { title: "Свет", note: "" }, firstId, firstDate);
  const second = prependIdea(first, { title: "Планировка", note: "" }, secondId, secondDate);
  assert.deepEqual(readIdeas(second).map(({ id }) => id), [secondId, firstId]);
});

test("пустое название и превышение лимитов отклоняются", () => {
  for (const input of [
    { title: "   ", note: "" },
    { title: "я".repeat(161), note: "" },
    { title: "Свет", note: "я".repeat(5001) },
  ]) {
    assert.throws(() => prependIdea(null, input, firstId, firstDate));
  }
});

test("повреждённые сохранённые данные не перезаписываются", () => {
  assert.deepEqual(readIdeas(null), []);
  for (const raw of ["{", '[{"title":"Свет"}]']) {
    assert.throws(() => prependIdea(raw, { title: "Кухня", note: "" }, firstId, firstDate));
  }
});

test("импорт сохраняет ID и дату идеи и ограничивает размер запроса", () => {
  const [entry] = readIdeas(prependIdea(null, { title: "Свет", note: "Кухня" }, firstId, firstDate));
  assert.deepEqual(importIdeasSchema.parse([entry]), [entry]);
  assert.equal(importIdeasSchema.safeParse(Array.from({ length: importBatchSize + 1 }, () => entry)).success, false);
});

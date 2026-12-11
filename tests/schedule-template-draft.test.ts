import assert from "node:assert/strict";
import test from "node:test";
import { defaultSchedule, maxScheduleBriefLength, parseScheduleTemplate, type ScheduleSlot } from "../src/lib/schedule-template.ts";
import {
  newTemplateSlot, orderedSlots, removeSlotFromDraft, slotsForDay, templateCountLabel,
  templatesEqual, validateTemplateDraft,
} from "../src/lib/schedule-template-draft.ts";

function slot(id: string, day: number, changes: Partial<ScheduleSlot> = {}): ScheduleSlot {
  return { ...newTemplateSlot(day, id), title: `Слот ${id}`, platforms: ["telegram"], ...changes };
}

test("подробное описание сохраняется в версии и участвует в проверке изменений черновика", () => {
  const original = defaultSchedule[0];
  const brief = "Подготовить ролик о свете.\n\nПоказать общий план и детали.";
  const slots = parseScheduleTemplate([{ ...original, brief }]);
  assert.equal(slots[0].brief, brief);
  assert.equal(templatesEqual([original], slots), false);
  assert.equal(templatesEqual([original], [{ ...original, brief: "" }]), true);
  assert.equal(validateTemplateDraft(slots).valid, true);
  const tooLong = validateTemplateDraft([{ ...original, brief: "а".repeat(maxScheduleBriefLength + 1) }]);
  assert.ok(tooLong.fieldErrors[original.id].brief);
});

test("типовой шаблон проходит клиентскую валидацию черновика", () => {
  const result = validateTemplateDraft(defaultSchedule);
  assert.equal(result.valid, true);
  assert.deepEqual(result.errorSlotIds, []);
  assert.equal(result.formError, undefined);
});

test("пустое название и отсутствие площадок попадают в поля конкретного слота", () => {
  const draft = [slot("mon-video", 0, { title: "   " }), slot("tue-post", 1, { platforms: [] })];
  const result = validateTemplateDraft(draft);
  assert.equal(result.valid, false);
  assert.deepEqual(result.errorSlotIds, ["mon-video", "tue-post"]);
  assert.equal(result.fieldErrors["mon-video"].title, "Укажите название рубрики — от 1 до 100 символов.");
  assert.equal(result.fieldErrors["tue-post"].platforms, "Выберите хотя бы одну площадку.");
  assert.equal(result.fieldErrors["mon-video"].platforms, undefined);
});

test("ограничения длины и формата времени проверяются по существующей Zod-схеме", () => {
  const draft = [slot("mon-video", 0, { description: "д".repeat(221) }), slot("tue-post", 1, { time: "24:00" })];
  const result = validateTemplateDraft(draft);
  assert.equal(result.fieldErrors["mon-video"].description, "Краткое описание — не более 220 символов.");
  assert.equal(result.fieldErrors["tue-post"].time, "Укажите время в формате ЧЧ:ММ.");
});

test("ошибки уровня всего шаблона не привязываются к случайному слоту", () => {
  const duplicate = validateTemplateDraft([slot("same", 0), slot("same", 1)]);
  assert.equal(duplicate.valid, false);
  assert.deepEqual(duplicate.errorSlotIds, []);
  assert.equal(duplicate.formError, "Идентификаторы слотов должны быть уникальными.");

  const tooMany = validateTemplateDraft(Array.from({ length: 41 }, (_, index) => slot(`slot-${index}`, index % 7)));
  assert.equal(tooMany.valid, false);
  assert.equal(tooMany.formError, "В шаблоне может быть не более 40 слотов.");
});

test("после удаления выбирается соседний слот в порядке отображения", () => {
  const draft = [slot("mon-a", 0), slot("tue-a", 1), slot("wed-a", 2)];
  assert.equal(removeSlotFromDraft(draft, "tue-a").nextId, "wed-a");
  assert.equal(removeSlotFromDraft(draft, "wed-a").nextId, "tue-a");
  assert.equal(removeSlotFromDraft(draft, "mon-a").nextId, "tue-a");
  assert.equal(removeSlotFromDraft([slot("only", 3)], "only").nextId, undefined);
});

test("удаление сохраняет идентификаторы оставшихся слотов и их порядок в дне", () => {
  const draft = [slot("mon-a", 0), slot("mon-b", 0), slot("tue-a", 1)];
  const result = removeSlotFromDraft(draft, "mon-a");
  assert.deepEqual(result.slots.map(({ id }) => id), ["mon-b", "tue-a"]);
  assert.deepEqual(result.slots.map(({ day }) => day), [0, 1]);
});

test("слоты группируются по дням недели, внутри дня сохраняется порядок черновика", () => {
  const draft = [slot("fri", 4), slot("mon-a", 0), slot("mon-b", 0), slot("sun", 6)];
  assert.deepEqual(orderedSlots(draft).map(({ id }) => id), ["mon-a", "mon-b", "fri", "sun"]);
  assert.deepEqual(slotsForDay(draft, 0).map(({ id }) => id), ["mon-a", "mon-b"]);
  assert.deepEqual(slotsForDay(draft, 2), []);
});

test("счётчик слотов согласован с русскими формами", () => {
  assert.equal(templateCountLabel(0), "0 слотов");
  assert.equal(templateCountLabel(1), "1 слот");
  assert.equal(templateCountLabel(2), "2 слота");
  assert.equal(templateCountLabel(4), "4 слота");
  assert.equal(templateCountLabel(5), "5 слотов");
  assert.equal(templateCountLabel(11), "11 слотов");
  assert.equal(templateCountLabel(21), "21 слот");
});

test("сравнение черновика замечает изменения полей и площадок", () => {
  const base = [slot("mon-a", 0, { platforms: ["telegram", "vk"] })];
  assert.equal(templatesEqual(base, [slot("mon-a", 0, { platforms: ["telegram", "vk"] })]), true);
  assert.equal(templatesEqual(base, [slot("mon-a", 0, { platforms: ["vk", "telegram"] })]), false);
  assert.equal(templatesEqual(base, [slot("mon-a", 0, { time: "10:00", platforms: ["telegram", "vk"] })]), false);
  assert.equal(templatesEqual(base, [slot("mon-a", 1, { platforms: ["telegram", "vk"] })]), false);
});

test("черновик замечает изменение целей и несовместимый способ", () => {
  const base = [slot("mon-a", 0, {
    platforms: ["instagram"], targets: [{ platformKey: "instagram", method: "reels" }],
  })];
  assert.equal(templatesEqual(base, [slot("mon-a", 0, {
    platforms: ["instagram"], targets: [{ platformKey: "instagram", method: "reels" }],
  })]), true);
  assert.equal(templatesEqual(base, [slot("mon-a", 0, {
    platforms: ["instagram"], targets: [{ platformKey: "instagram", method: "stories" }],
  })]), false);

  const invalid = validateTemplateDraft([slot("mon-a", 0, {
    platforms: ["instagram"], targets: [{ platformKey: "instagram", method: "stories" }],
  })]);
  assert.equal(invalid.valid, false);
  assert.deepEqual(invalid.errorSlotIds, ["mon-a"]);
  assert.equal(invalid.fieldErrors["mon-a"].targets, "Проверьте способы публикации: для каждой площадки нужен совместимый способ.");
});

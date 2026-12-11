import { maxScheduleBriefLength, templateSchema, weekdays, type ScheduleSlot } from "./schedule-template.ts";

/**
 * Field-level helpers for the weekly template draft.
 *
 * The editor keeps one draft array and selects a slot by its stable id. These
 * helpers are shared by the editor and the tests so validation messages and
 * neighbour selection do not depend on array indexes in the UI.
 */
export type TemplateField = "id" | "day" | "title" | "description" | "brief" | "time" | "format" | "platforms" | "targets";

export type TemplateFieldErrors = Partial<Record<TemplateField, string>>;

export type TemplateDraftValidation = {
  valid: boolean;
  fieldErrors: Record<string, TemplateFieldErrors>;
  errorSlotIds: string[];
  formError?: string;
};

const templateFieldMessages: Record<TemplateField, string> = {
  id: "Идентификатор слота: строчные латинские буквы, цифры и дефис, до 64 символов.",
  day: "Выберите день недели.",
  title: "Укажите название рубрики — от 1 до 100 символов.",
  description: "Краткое описание — не более 220 символов.",
  brief: `Подробное описание — не более ${maxScheduleBriefLength} символов.`,
  time: "Укажите время в формате ЧЧ:ММ.",
  format: "Выберите формат публикации.",
  platforms: "Выберите хотя бы одну площадку.",
  targets: "Проверьте способы публикации: для каждой площадки нужен совместимый способ.",
};

function isTemplateField(value: unknown): value is TemplateField {
  return typeof value === "string" && Object.hasOwn(templateFieldMessages, value);
}

export function validateTemplateDraft(slots: ScheduleSlot[]): TemplateDraftValidation {
  const parsed = templateSchema.safeParse(slots);
  if (parsed.success) return { valid: true, fieldErrors: {}, errorSlotIds: [] };
  const fieldErrors: Record<string, TemplateFieldErrors> = {};
  const errorSlotIds: string[] = [];
  let formError: string | undefined;
  for (const issue of parsed.error.issues) {
    const [index, key] = issue.path;
    const slot = typeof index === "number" ? slots[index] : undefined;
    if (!slot) {
      formError ??= issue.code === "too_big"
        ? "В шаблоне может быть не более 40 слотов."
        : "Идентификаторы слотов должны быть уникальными.";
      continue;
    }
    const field: TemplateField = isTemplateField(key) ? key : "title";
    if (!fieldErrors[slot.id]) {
      fieldErrors[slot.id] = {};
      errorSlotIds.push(slot.id);
    }
    fieldErrors[slot.id][field] ??= templateFieldMessages[field];
  }
  return { valid: false, fieldErrors, errorSlotIds, formError };
}

/** Slots in the order the editor displays them: Monday first, draft order inside a day. */
export function orderedSlots(slots: ScheduleSlot[]): ScheduleSlot[] {
  return weekdays.flatMap((_, day) => slots.filter((slot) => slot.day === day));
}

export function slotsForDay(slots: ScheduleSlot[], day: number): ScheduleSlot[] {
  return slots.filter((slot) => slot.day === day);
}

/**
 * Removes one slot and suggests the neighbour to select next. Existing ids of
 * the remaining slots are never changed.
 */
export function removeSlotFromDraft(slots: ScheduleSlot[], id: string): { slots: ScheduleSlot[]; nextId?: string } {
  const index = orderedSlots(slots).findIndex((slot) => slot.id === id);
  const remaining = slots.filter((slot) => slot.id !== id);
  if (index < 0) return { slots: remaining };
  const display = orderedSlots(remaining);
  return { slots: remaining, nextId: display[Math.min(index, display.length - 1)]?.id };
}

export function newTemplateSlot(day: number, id: string): ScheduleSlot {
  return { id, day, title: "Новый слот", description: "", time: "12:00", format: "post", platforms: [] };
}

export function templateCountLabel(count: number): string {
  const mod100 = count % 100;
  const mod10 = count % 10;
  const word = mod100 >= 11 && mod100 <= 14 ? "слотов"
    : mod10 === 1 ? "слот"
      : mod10 >= 2 && mod10 <= 4 ? "слота"
        : "слотов";
  return `${count} ${word}`;
}

function samePlatforms(a: readonly string[], b: readonly string[]) {
  return a.length === b.length && a.every((key, index) => key === b[index]);
}

function sameTargets(a: ScheduleSlot["targets"], b: ScheduleSlot["targets"]) {
  const left = a ?? [];
  const right = b ?? [];
  return left.length === right.length && left.every((target, index) => {
    const other = right[index];
    return target.platformKey === other.platformKey && target.method === other.method;
  });
}

export function templatesEqual(a: ScheduleSlot[], b: ScheduleSlot[]): boolean {
  return a.length === b.length && a.every((slot, index) => {
    const other = b[index];
    return slot.id === other.id && slot.day === other.day && slot.title === other.title
      && slot.description === other.description && (slot.brief ?? "") === (other.brief ?? "")
      && slot.time === other.time && slot.format === other.format
      && samePlatforms(slot.platforms, other.platforms) && sameTargets(slot.targets, other.targets);
  });
}

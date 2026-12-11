import { z } from "zod";
import { isPastPublicationDate, shiftDate, weekStart, type PublicationEntry } from "./publications.ts";
import { isPublicationMethodCompatible, publicationMethodKeys, type PublicationMethod } from "./publication-methods.ts";
import { occupiesSlotStatus } from "./schedule-slot-occupancy.ts";

export const slotId = z.string().regex(/^[a-z0-9-]{1,64}$/);
const platformKey = z.string().regex(/^[a-z][a-z0-9_]{0,47}$/);

export type ScheduleSlotTarget = {
  platformKey: string;
  /** null keeps legacy compatibility for this platform; it is not a guessed method. */
  method: PublicationMethod | null;
};

const slotTargetSchema = z.object({
  platformKey,
  method: z.enum(publicationMethodKeys).nullable(),
});

export const maxScheduleBriefLength = 4_000;

const slotFields = z.object({
  id: slotId, day: z.number().int().min(0).max(6), title: z.string().trim().min(1).max(100),
  description: z.string().trim().max(220),
  brief: z.string().trim().max(maxScheduleBriefLength).optional(),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  format: z.enum(["article", "post", "carousel", "video"]),
  platforms: z.array(platformKey).min(1).max(20)
    .refine((keys) => new Set(keys).size === keys.length),
  /** One target per platform. Absent means a legacy slot with format-only compatibility. */
  targets: z.array(slotTargetSchema).min(1).max(20).optional(),
});

const slotSchema = slotFields.superRefine((slot, ctx) => {
  if (!slot.targets?.length) return;
  const targetKeys = slot.targets.map((target) => target.platformKey);
  if (new Set(targetKeys).size !== targetKeys.length) {
    ctx.addIssue({ code: "custom", path: ["targets"], message: "У каждой площадки может быть только одна цель публикации." });
  }
  if (targetKeys.length !== slot.platforms.length || targetKeys.some((key) => !slot.platforms.includes(key))) {
    ctx.addIssue({ code: "custom", path: ["targets"], message: "Цели публикации должны совпадать с выбранными площадками." });
  }
  for (const target of slot.targets) {
    if (target.method !== null && !isPublicationMethodCompatible(target.platformKey, target.method, slot.format)) {
      ctx.addIssue({ code: "custom", path: ["targets"], message: "Способ публикации несовместим с форматом слота и площадкой." });
    }
  }
});

export const templateSchema = z.array(slotSchema).max(40).refine((slots) => new Set(slots.map(({ id }) => id)).size === slots.length);
export type ScheduleSlot = z.infer<typeof slotSchema>;
export const weekdays = ["Понедельник", "Вторник", "Среда", "Четверг", "Пятница", "Суббота", "Воскресенье"];

export const defaultSchedule: ScheduleSlot[] = [
  { id: "mon-video", day: 0, title: "Эстетический ролик", description: "Реализованный интерьер. Атмосфера, свет, материалы.", time: "19:00", format: "video", platforms: ["instagram", "vk"] },
  { id: "tue-carousel", day: 1, title: "Карусель", description: "Архитектурные решения, материалы или полезная подборка.", time: "12:00", format: "carousel", platforms: ["instagram", "vk"] },
  { id: "tue-post", day: 1, title: "Пост к карусели", description: "", time: "12:00", format: "post", platforms: ["telegram"] },
  { id: "wed-video", day: 2, title: "Познавательный ролик", description: "Интересная деталь, материал, мебель или сравнение решений.", time: "19:00", format: "video", platforms: ["instagram", "vk"] },
  { id: "thu-article", day: 3, title: "Экспертная статья", description: "Подробное раскрытие профессиональной темы.", time: "12:00", format: "article", platforms: ["dzen"] },
  { id: "thu-post", day: 3, title: "Пост к статье", description: "", time: "12:00", format: "post", platforms: ["telegram"] },
  { id: "fri-video", day: 4, title: "Экспертный ролик", description: "Разбор собственного проекта с авторской озвучкой.", time: "19:00", format: "video", platforms: ["instagram", "vk"] },
  { id: "sat-carousel", day: 5, title: "Карусель", description: "Портфолио, интерьерная композиция или история проекта.", time: "11:00", format: "carousel", platforms: ["instagram", "vk"] },
  { id: "sat-post", day: 5, title: "Пост к карусели", description: "", time: "11:00", format: "post", platforms: ["telegram"] },
  ...Array.from({ length: 5 }, (_, day): ScheduleSlot => ({ id: `threads-${day}`, day, title: "Пост в Threads", description: "", time: "09:00", format: "post", platforms: ["threads"] })),
];

export function slotTargets(slot: ScheduleSlot): ScheduleSlotTarget[] {
  return slot.targets?.length ? slot.targets : slot.platforms.map((key) => ({ platformKey: key, method: null }));
}

/**
 * The single TypeScript rule for the effective stored template:
 * NULL or malformed JSON falls back to the standard template, while an
 * explicitly empty array stays empty. The SQL RPC mirrors this rule.
 */
export function parseScheduleTemplate(value: unknown): ScheduleSlot[] {
  return templateSchema.safeParse(value).data ?? defaultSchedule;
}

export function slotTargetFor(slot: ScheduleSlot, platform: string) {
  return slot.targets?.find((target) => target.platformKey === platform);
}

function samePlatformSet(left: readonly string[], right: readonly string[]) {
  return left.length === right.length && left.every((key) => right.includes(key));
}

/**
 * Older clients do not know `targets`. Preserve them when the incoming slot
 * still has the same platform set; never resurrect targets for a slot whose
 * platforms were deliberately changed.
 */
export function preserveSlotTargets(incoming: ScheduleSlot[], stored: ScheduleSlot[]): ScheduleSlot[] {
  return incoming.map((slot) => {
    const previous = stored.find((candidate) => candidate.id === slot.id);
    if (!slot.targets && previous?.targets?.length && samePlatformSet(slot.platforms, previous.platforms)) {
      return { ...slot, targets: previous.targets };
    }
    return slot;
  });
}

export function fitsSlot(
  slot: ScheduleSlot,
  date: string,
  format: PublicationEntry["material"]["format"],
  platform: string,
  method?: PublicationMethod | null,
) {
  if (shiftDate(weekStart(date), slot.day) !== date) return false;
  if (slot.format !== format || !slot.platforms.includes(platform)) return false;
  const resolved = method ?? null;
  if (resolved !== null && !isPublicationMethodCompatible(platform, resolved, format)) return false;
  if (!slot.targets?.length) return true;
  const target = slotTargetFor(slot, platform);
  if (!target) return false;
  if (target.method !== null && target.method !== resolved) return false;
  return true;
}

export function canPlace(entry: PublicationEntry, slot: ScheduleSlot, date: string, today: string, entries: PublicationEntry[]) {
  return !isPastPublicationDate(date, today) && entry.status !== "published"
    && fitsSlot(slot, date, entry.material.format, entry.platform_key, entry.publication_method ?? null)
    && !entries.some((other) => other.id !== entry.id && occupiesSlotStatus(other.status) && other.scheduled_on === date
      && other.schedule_slot === slot.id && other.platform_key === entry.platform_key);
}

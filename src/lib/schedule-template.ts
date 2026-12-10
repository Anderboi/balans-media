import { z } from "zod";
import { isPastPublicationDate, shiftDate, weekStart, type PublicationEntry } from "./publications.ts";
import { occupiesSlotStatus } from "./schedule-slot-occupancy.ts";

export const slotId = z.string().regex(/^[a-z0-9-]{1,64}$/);
const slotSchema = z.object({
  id: slotId, day: z.number().int().min(0).max(6), title: z.string().trim().min(1).max(100),
  description: z.string().trim().max(220), time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  format: z.enum(["article", "post", "carousel", "video"]),
  platforms: z.array(z.string().regex(/^[a-z][a-z0-9_]{0,47}$/)).min(1).max(20)
    .refine((keys) => new Set(keys).size === keys.length),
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

export function fitsSlot(slot: ScheduleSlot, date: string, format: PublicationEntry["material"]["format"], platform: string) {
  return shiftDate(weekStart(date), slot.day) === date && slot.format === format && slot.platforms.includes(platform);
}

export function canPlace(entry: PublicationEntry, slot: ScheduleSlot, date: string, today: string, entries: PublicationEntry[]) {
  return !isPastPublicationDate(date, today) && entry.status !== "published" && fitsSlot(slot, date, entry.material.format, entry.platform_key)
    && !entries.some((other) => other.id !== entry.id && occupiesSlotStatus(other.status) && other.scheduled_on === date
      && other.schedule_slot === slot.id && other.platform_key === entry.platform_key);
}

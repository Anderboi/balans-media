import { z } from "zod";
import { publicationMethodKeys, type PublicationMethod } from "./publication-methods.ts";
import type { Format, Readiness } from "./studio.ts";

export const httpsLinkSchema = z.string().trim().max(2048).refine((value) => {
  if (!/^https:\/\//i.test(value) || /[\u0000-\u0020]/.test(value)) return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password;
  } catch {
    return false;
  }
});

export const calendarDate = z.iso.date().refine((value) => !value.startsWith("0000-"));

export function isPastPublicationDate(date: string | null, today: string) {
  return date !== null && date < today;
}
const publicationRevision = z.number().int().min(0).max(2_147_483_646);
const publicationFields = z.object({
  id: z.uuid(),
  itemId: z.uuid(),
  platformKey: z.string().regex(/^[a-z][a-z0-9_]{0,47}$/),
  revision: publicationRevision.nullable(),
});

const optionalPostUrl = z.preprocess(
  (value) => typeof value === "string" && !value.trim() ? null : value ?? null,
  httpsLinkSchema.nullable(),
);

export const scheduledPublicationRequest = z.object({
  itemId: z.uuid(), planned: calendarDate, slot: z.string().regex(/^[a-z0-9-]{1,64}$/).nullable(),
  date: calendarDate,
  releases: z.array(z.object({ id: z.uuid(), revision: publicationRevision, url: optionalPostUrl }))
    .min(1).max(20).refine((rows) => new Set(rows.map(({ id }) => id)).size === rows.length),
});

export const publicationRequest = z.discriminatedUnion("kind", [
  publicationFields.extend({
    kind: z.literal("plan"), date: calendarDate.nullable(), platformDeferred: z.boolean().optional(),
    publicationMethod: z.enum(publicationMethodKeys).nullable().optional(),
  }),
  publicationFields.extend({ kind: z.literal("deferred"), revision: publicationRevision, enabled: z.boolean() }),
  publicationFields.extend({ kind: z.literal("publish"), date: calendarDate, url: optionalPostUrl }),
  publicationFields.extend({
    kind: z.literal("method"), revision: publicationRevision, publicationMethod: z.enum(publicationMethodKeys),
  }),
]).refine(request => request.kind !== "plan" || !request.platformDeferred || !!request.date,
  "Для отложенной публикации укажите дату.");

export type Publication = {
  id: string; item_id: string; platform_key: string; revision: number;
  status: "reserve" | "scheduled" | "published";
  scheduled_on: string | null; published_on: string | null; published_url: string | null;
  platform_deferred?: boolean;
  is_pinned?: boolean;
  schedule_slot?: string | null; scheduled_time?: string | null;
  publication_method?: PublicationMethod | null;
};
export type PublicationEntry = Publication & {
  created_at?: string;
  material: { title: string; format: Format; status?: Readiness; planning_note?: string };
  platform: { label: string };
};

export function dateInZone(timeZone: string, now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone, year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(now);
  const get = (name: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === name)?.value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}

export function shiftDate(date: string, days: number) {
  const cursor = new Date(date + "T00:00:00Z");
  cursor.setUTCDate(cursor.getUTCDate() + days);
  const min = Date.parse("0001-01-01T00:00:00Z");
  const max = Date.parse("9999-12-31T00:00:00Z");
  return new Date(Math.max(min, Math.min(max, cursor.getTime()))).toISOString().slice(0, 10);
}

export function weekStart(date: string) {
  const day = new Date(date + "T00:00:00Z").getUTCDay();
  return shiftDate(date, -((day + 6) % 7));
}

export function displayDate(date: string, options: Intl.DateTimeFormatOptions) {
  return new Intl.DateTimeFormat("ru-RU", { ...options, timeZone: "UTC" })
    .format(new Date(date + "T00:00:00Z"));
}

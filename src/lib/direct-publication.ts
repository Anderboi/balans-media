import { z } from "zod";
import { calendarDate, httpsLinkSchema } from "./publications.ts";
import { publicationMethodKeys, isPublicationMethodCompatible } from "./publication-methods.ts";
import { slotId } from "./schedule-template.ts";

export const directPublicationRequest = z.strictObject({
  requestId: z.uuid(),
  publishedOn: calendarDate,
  format: z.enum(["article", "post", "carousel", "video"]),
  title: z.string().trim().max(160).optional(),
  slot: z.strictObject({ id: slotId, date: calendarDate, revision: z.number().int().nonnegative() }).nullable(),
  targets: z.array(z.strictObject({
    platformKey: z.string().max(48),
    method: z.enum(publicationMethodKeys),
    url: httpsLinkSchema.nullish(),
  })).min(1).max(25),
}).refine(({ targets, format }) =>
  new Set(targets.map((target) => target.platformKey)).size === targets.length
  && targets.every((target) => isPublicationMethodCompatible(target.platformKey, target.method, format))
);

export type DirectPublicationRequest = z.infer<typeof directPublicationRequest>;

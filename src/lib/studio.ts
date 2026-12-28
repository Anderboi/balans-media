import { z } from "zod";
import type { JSONContent } from "@tiptap/core";
import { folderName, relativeSegments } from "./file-layout.ts";
import { publicationMethodKeys } from "./publication-methods.ts";
import { materialSourceSchema } from "./material-source.ts";
import { driveLinkSchema } from "./drive-link.ts";
import { isLocalVideoPath } from "./local-video-source.ts";

export const formats = { article: "Статья", post: "Пост", carousel: "Карусель", video: "Видео" } as const;
export const readiness = { draft: "Черновик", ready: "Готов" } as const;

const id = z.uuid();
const title = z.string().trim().min(1).max(160);
const revision = z.number().int().min(0).max(2_147_483_646);
const libraryTarget = z.object({ id, revision });
export const editLibraryItemSchema = z.discriminatedUnion("kind", [
  libraryTarget.extend({ kind: z.literal("rename"), title }),
  libraryTarget.extend({ kind: z.literal("package"), packageId: id.nullable(), previousPackageId: id.nullable() }),
]);
export const removeMaterialSchema = z.object({ id, revision, confirmed: z.literal(true) });
const status = z.enum(["draft", "ready"]);
export const createPackageSchema = z.object({ id, title, ideaId: id.nullable() });
const packageMatch = z.object({ id, previousTitle: z.string().min(1).max(160) });
export const changePackageSchema = z.discriminatedUnion("kind", [
  packageMatch.extend({ kind: z.literal("rename"), title }),
  packageMatch.extend({ kind: z.literal("delete"), confirmed: z.literal(true) }),
]);
const createFields = createPackageSchema.extend({ packageId: id.nullable() });
export const createItemSchema = z.discriminatedUnion("format", [
  createFields.extend({ format: z.enum(["article", "post"]) }),
  createFields.extend({ format: z.literal("carousel"), sourceUrl: materialSourceSchema }),
  createFields.extend({ format: z.literal("video"), sourceUrl: materialSourceSchema.nullable().optional(), status: status.optional() }),
]);

export const articleDocumentSchema = z.object({
  type: z.literal("doc"),
  content: z.array(z.json()).optional(),
}).refine((value) => JSON.stringify(value).length <= 120_000);

export const maxCarouselSlides = 20;
export const carouselSlidesSchema = z.array(z.object({
  id,
  fileName: z.string().min(1).max(255),
  relativePath: z.string().refine((path) => relativeSegments(path) !== null).optional(),
})).min(1).max(maxCarouselSlides).refine((slides) => new Set(slides.map((slide) => slide.id)).size === slides.length);

export const carouselDocumentSchema = z.object({ type: z.literal("carousel"), slides: carouselSlidesSchema });
export const maxImportTextLength = 50_000;
const importText = z.string().max(maxImportTextLength).refine((text) => text.trim().length > 0);
const platformKey = z.string().regex(/^[a-z][a-z0-9_]{0,47}$/);
const importFields = createPackageSchema.extend({
  packageId: id.nullable(), status,
  platforms: z.array(platformKey).max(25).refine((keys) => new Set(keys).size === keys.length).default([]),
  publicationMethods: z.record(platformKey, z.enum(publicationMethodKeys).nullable()).optional(),
});
const fileImportSchema = z.discriminatedUnion("format", [
  importFields.extend({ format: z.literal("article"), text: importText, markdown: z.boolean() }),
  importFields.extend({ format: z.literal("post"), text: importText }),
  importFields.extend({ format: z.literal("carousel"), slides: carouselSlidesSchema }),
]);
const driveImportSchema = importFields.extend({
  format: z.enum(["article", "carousel"]), sourceUrl: driveLinkSchema,
}).refine(({ platforms }) => platforms.length > 0);
const videoImportSchema = z.union([
  importFields.extend({ format: z.literal("video"), localVideoPath: z.string().refine(isLocalVideoPath) }).strict(),
  importFields.extend({ format: z.literal("video"), sourceUrl: materialSourceSchema }).strict(),
]);
export const importMaterialSchema = z.union([driveImportSchema, fileImportSchema, videoImportSchema]).refine((value) => {
  const methods = value.publicationMethods ?? {};
  return Object.keys(methods).every((key) => value.platforms.includes(key));
}, { message: "Способ публикации указан для невыбранной площадки." });

export const readinessSchema = z.object({ id, revision, status }).strict();
const materialFields = z.object({ id, revision, title, status });
export const saveItemSchema = z.discriminatedUnion("format", [
  materialFields.extend({
    format: z.literal("article"), document: articleDocumentSchema, sourceUrl: driveLinkSchema.nullable().optional(),
  }),
  materialFields.extend({ format: z.literal("post"), text: z.string().max(maxImportTextLength) }),
  materialFields.extend({
    format: z.literal("carousel"), slides: carouselSlidesSchema.nullable(), sourceUrl: materialSourceSchema.nullable().optional(),
  }).refine((value) => value.status === "draft" || Boolean(value.slides || value.sourceUrl)),
  materialFields.extend({ format: z.literal("video"), sourceUrl: materialSourceSchema.nullable() }),
]);

const variantCreatedAt = z.iso.datetime({ offset: true });

export const saveVariantSchema = z.object({
  itemId: id,
  platform: platformKey,
  revision: revision.nullable(),
  createdAt: variantCreatedAt.nullish(),
  text: z.string().max(30_000),
  hashtags: z.string().max(1000),
});

export const removeVariantSchema = saveVariantSchema.pick({ itemId: true, platform: true }).extend({
  revision,
  createdAt: variantCreatedAt,
  confirmed: z.literal(true),
});

export function documentFromNote(note: string) {
  return {
    type: "doc" as const,
    content: note.split(/\r\n?|\n/).map((line) => ({
      type: "paragraph",
      ...(line ? { content: [{ type: "text", text: line }] } : {}),
    })),
  };
}

export type SaveMaterial = z.infer<typeof saveItemSchema>;
export type Format = keyof typeof formats;
export type ImportFormat = z.infer<typeof importMaterialSchema>["format"];
export type Readiness = keyof typeof readiness;
export type CarouselSlide = z.infer<typeof carouselSlidesSchema>[number];
export type StudioPackage = { id: string; title: string; folder_name: string | null };
export function studioPackageFolder(pack: StudioPackage) {
  return pack.folder_name ?? folderName("", pack.id);
}
export type StudioItemSummary = {
  id: string; title: string; format: Format; status: Readiness; package_id: string | null; revision: number;
};
export type StudioItem = StudioItemSummary & {
  idea_id: string | null; text_body: string; source_url: string | null; local_video_path?: string | null; planning_note?: string;
} & (
  | { format: "article"; document: JSONContent }
  | { format: "post" | "video"; document: null }
  | { format: "carousel"; document: z.infer<typeof carouselDocumentSchema> | null }
);
export type StudioVariant = { platform_key: string; revision: number; text_body: string; hashtags: string; created_at: string };
export type Platform = { key: string; label: string; channel?: import("./workspace-settings.ts").Channel };

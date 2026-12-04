import { z } from "zod";
import { relativeSegments } from "../file-layout.ts";

export const exportPresets = {
  vertical: { label: "9:16 · 1080 × 1920", width: 1080, height: 1920, fps: 30, codec: "h264", audioCodec: "aac" },
  square: { label: "1:1 · 1080 × 1080", width: 1080, height: 1080, fps: 30, codec: "h264", audioCodec: "aac" },
  portrait: { label: "4:5 · 1080 × 1350", width: 1080, height: 1350, fps: 30, codec: "h264", audioCodec: "aac" },
  landscape: { label: "16:9 · 1920 × 1080", width: 1920, height: 1080, fps: 30, codec: "h264", audioCodec: "aac" },
} as const;

export const videoTemplates = { educational: { title: "Короткая образовательная история", intro: "Вопрос или наблюдение", middle: "Примеры", ending: "Вывод" } };
export const visualStyles = { original: { title: "Визуальный стиль исходников", instructions: "Использовать предоставленные исходники и сохранять их пропорции." } };
export const brandingProfiles = {
  balans: {
    name: "Balans", font: "Golos Text Variable, Arial, sans-serif", titleFont: "PT Serif, Georgia, serif",
    background: "#201F1B", text: "#FAF8F3", accent: "#EEDFD7", inset: 0.08,
  },
} as const;

const id = z.uuid();
const duration = z.number().int().min(1).max(24 * 60 * 60 * 1000);
const gain = z.number().min(0).max(1);
export const assetPathSchema = z.string().refine((value) => relativeSegments(value) !== null);
export const assetSchema = z.object({
  id, name: z.string().min(1).max(255), kind: z.enum(["video", "image", "audio"]),
  durationMs: duration.nullable(), relativePath: assetPathSchema.optional(),
});

const sceneSchema = z.object({
  id, assetId: id, title: z.string().max(180),
  durationMs: duration.max(180_000), trimMs: z.number().int().min(0).max(86_400_000),
  fit: z.enum(["cover", "contain"]), focusX: z.number().min(0).max(100), focusY: z.number().min(0).max(100),
  transition: z.enum(["cut", "fade"]), lengthMode: z.enum(["trim", "loop"]),
  zoom: z.boolean(),
});

const audioSchema = z.object({ assetId: id, gain });
const captionSchema = z.object({
  text: z.string().min(1).max(500), startMs: z.number().int().nonnegative(), endMs: duration,
}).refine((value) => value.endMs > value.startMs);

export const videoProjectSchema = z.object({
  schemaVersion: z.literal(1),
  motionTemplateId: z.literal("clay-story"), motionTemplateVersion: z.literal(1),
  videoTemplateId: z.literal("educational"), visualStyleId: z.literal("original"),
  brandingProfileId: z.literal("balans"),
  preset: z.enum(["vertical", "square", "portrait", "landscape"]),
  title: z.string().max(160), outro: z.string().max(180),
  assets: z.array(assetSchema).max(102).refine((list) => new Set(list.map((item) => item.id)).size === list.length),
  scenes: z.array(sceneSchema).max(100).refine((list) => new Set(list.map((item) => item.id)).size === list.length),
  narration: audioSchema.nullable(), music: audioSchema.nullable(), captions: z.array(captionSchema).max(1500),
}).refine((value) => JSON.stringify(value).length <= 200_000);

export type VideoProject = z.infer<typeof videoProjectSchema>;
export type VideoAsset = z.infer<typeof assetSchema>;
export type ProjectScene = z.infer<typeof sceneSchema>;

export const montageSchema = z.object({
  project: videoProjectSchema,
  output: z.object({ path: assetPathSchema, project: videoProjectSchema, editPlan: z.unknown() }).optional(),
});

export function newProject(title = ""): VideoProject {
  return {
    schemaVersion: 1, motionTemplateId: "clay-story", motionTemplateVersion: 1,
    videoTemplateId: "educational", visualStyleId: "original", brandingProfileId: "balans",
    preset: "vertical", title, outro: "", assets: [], scenes: [], narration: null, music: null, captions: [],
  };
}

export function sceneFromAsset(asset: VideoAsset, id: string): ProjectScene {
  return {
    id, assetId: asset.id, title: "", durationMs: Math.min(3000, asset.durationMs ?? 3000), trimMs: 0,
    fit: "cover", focusX: 50, focusY: 50, transition: "cut", lengthMode: "trim", zoom: asset.kind === "image",
  };
}

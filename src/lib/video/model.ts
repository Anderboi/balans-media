import { z } from "zod";
import { relativeSegments } from "../file-layout.ts";
import { videoFonts, type VideoFont } from "./fonts.ts";

export const exportPresets = {
  vertical: { label: "9:16 · 1080 × 1920", width: 1080, height: 1920, fps: 30, codec: "h264", audioCodec: "aac" },
  vertical60: { label: "9:16 · 1080 × 1920 · 60 FPS", width: 1080, height: 1920, fps: 60, codec: "h264", audioCodec: "aac" },
  square: { label: "1:1 · 1080 × 1080", width: 1080, height: 1080, fps: 30, codec: "h264", audioCodec: "aac" },
  portrait: { label: "4:5 · 1080 × 1350", width: 1080, height: 1350, fps: 30, codec: "h264", audioCodec: "aac" },
  landscape: { label: "16:9 · 1920 × 1080", width: 1920, height: 1080, fps: 30, codec: "h264", audioCodec: "aac" },
} as const;

export const videoTemplates = {
  educational: { title: "Короткая образовательная история", intro: "Вопрос или наблюдение", middle: "Примеры", ending: "Вывод" },
  "materials-composition": { title: "Композиция материалов", intro: "Тизер и интерьер", middle: "Мудборд и образцы", ending: "Возврат к интерьеру или мудборду" },
  "materials-composition-2": { title: "Композиция материалов 2", intro: "Интерьер и хук", middle: "Мудборд и материалы", ending: "Палитра и петля" },
};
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
  dimensions: z.object({ width: z.number().int().positive(), height: z.number().int().positive() }).optional(),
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

const videoFontSchema = z.enum(Object.keys(videoFonts) as VideoFont[]);

export const materialsV2Template = "materials-composition-2";
export const materialsV2Bpm = 100;
export const defaultRoomFocus = { x: 0.5, y: 0.5, zoom: 1.4 };
export const defaultMaterialsV2 = { cta: "Сохраните палитру", mode: "matchcut" as const };
const roomFocus = z.object({ x: gain, y: gain, zoom: z.number().min(1).max(2.5) });

const materialsSchema = z.object({
  interior: id.optional(), moodboard: id.optional(),
  samples: z.array(z.object({
    assetId: id, title: z.string().max(80), customTitle: z.boolean().optional(),
    use: z.string().max(80).optional(), roomFocus: roomFocus.optional(), sfx: id.optional(), cutout: z.boolean().optional(),
  })).max(7)
    .refine((samples) => new Set(samples.map(({ assetId }) => assetId)).size === samples.length),
  bpm: z.number().int().min(50).max(180), firstBeatMs: z.number().int().min(0).max(86_400_000),
  finale: z.enum(["none", "interior", "moodboard"]), tone: z.enum(["light", "dark"]),
  fonts: z.object({ intro: videoFontSchema, labels: videoFontSchema }).optional(),
  version2: z.object({
    cta: z.string().max(80), mode: z.enum(["matchcut", "swatch-only"]), whoosh: id.optional(),
  }).optional(),
});

export const videoProjectSchema = z.object({
  schemaVersion: z.literal(1),
  motionTemplateId: z.enum(["clay-story", "materials-composition", materialsV2Template]), motionTemplateVersion: z.literal(1),
  videoTemplateId: z.enum(["educational", "materials-composition", materialsV2Template]), visualStyleId: z.literal("original"),
  brandingProfileId: z.literal("balans"),
  preset: z.enum(["vertical", "vertical60", "square", "portrait", "landscape"]),
  title: z.string().max(160), outro: z.string().max(180),
  assets: z.array(assetSchema).max(119).refine((list) => new Set(list.map((item) => item.id)).size === list.length),
  scenes: z.array(sceneSchema).max(100).refine((list) => new Set(list.map((item) => item.id)).size === list.length),
  narration: audioSchema.nullable(), music: audioSchema.nullable(), captions: z.array(captionSchema).max(1500),
  materials: materialsSchema.optional(),
}).refine((value) => JSON.stringify(value).length <= 200_000)
  .refine((value) => value.motionTemplateId === materialsV2Template
    ? Boolean(value.materials) && value.preset === "vertical"
    : value.motionTemplateId === "materials-composition"
      ? Boolean(value.materials) && (value.preset === "vertical" || value.preset === "vertical60")
      : value.preset !== "vertical60");

export type VideoProject = z.infer<typeof videoProjectSchema>;
export type VideoAsset = z.infer<typeof assetSchema>;
export type ProjectScene = z.infer<typeof sceneSchema>;
export type MaterialsSettings = z.infer<typeof materialsSchema>;
export type RoomFocus = z.infer<typeof roomFocus>;

export function roomZoomLimit(dimensions: VideoAsset["dimensions"]) {
  return dimensions && dimensions.width >= 2160 && dimensions.height >= 3840
    ? Math.min(2.5, Math.floor(Math.min(dimensions.width / 1080, dimensions.height / 1920) * 20) / 20)
    : 1.4;
}

export function materialCaption(sample: MaterialsSettings["samples"][number], fileName?: string) {
  const title = sample.title.trim();
  const importedTitle = fileName?.replace(/\.[^.]+$/, "").slice(0, 80).trim();
  return !sample.customTitle && (title === importedTitle || title === fileName) ? "" : sample.title;
}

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

export function newMaterialsSettings(): MaterialsSettings {
  return { samples: [], bpm: 80, firstBeatMs: 0, finale: "none", tone: "dark" };
}

export function sceneFromAsset(asset: VideoAsset, id: string): ProjectScene {
  return {
    id, assetId: asset.id, title: "", durationMs: Math.min(3000, asset.durationMs ?? 3000), trimMs: 0,
    fit: "cover", focusX: 50, focusY: 50, transition: "cut", lengthMode: "trim", zoom: asset.kind === "image",
  };
}

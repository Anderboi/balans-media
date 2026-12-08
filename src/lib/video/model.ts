import { z } from "zod";
import { relativeSegments } from "../file-layout.ts";
import { videoFonts, type VideoFont } from "./fonts.ts";
import { sceneProjectSchema } from "./video-template.ts";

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
  "material-editorial": { title: "Material Composition", intro: "Обложка", middle: "Интерьер и материалы", ending: "Индекс материалов" },
  "material-editorial-v2": { title: "Material Composition Editorial V2", intro: "Обложка", middle: "Интерьер и материалы", ending: "Индекс материалов" },
  "interior-showcase": { title: "Interior Showcase", intro: "Обложка", middle: "Интерьерные кадры", ending: "Финал" },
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
export const editorialTemplate = "material-editorial";
export const editorialV2Template = "material-editorial-v2";
export const interiorTemplate = "interior-showcase";
export const maxEditorialMaterials = 20;
export const minEditorialSceneMs = 800;
export const editorialBeatCounts = [1, 2, 3, 4, 6, 8, 12, 16] as const;
export type EditorialBeatCount = (typeof editorialBeatCounts)[number];
const editorialBeatCountSchema = z.union([
  z.literal(1), z.literal(2), z.literal(3), z.literal(4),
  z.literal(6), z.literal(8), z.literal(12), z.literal(16),
]);
const editorialRhythmBeatsSchema = z.object({
  intro: editorialBeatCountSchema.default(4),
  board: editorialBeatCountSchema.default(4),
  detail: editorialBeatCountSchema.default(4),
  outro: editorialBeatCountSchema.default(8),
});
const editorialRhythmSchema = z.object({
  enabled: z.boolean().default(false),
  bpm: z.number().min(50).max(180)
    .refine((value) => Math.abs(value * 10 - Math.round(value * 10)) < 1e-9, "BPM — с точностью до 0,1.")
    .default(120),
  firstBeatMs: z.number().int().min(0).max(86_400_000).default(0),
  syncOffsetMs: z.number().int().min(-250).max(250)
    .refine((value) => value % 10 === 0, "Смещение — с шагом 10 мс.")
    .default(0),
  beats: editorialRhythmBeatsSchema.default({ intro: 4, board: 4, detail: 4, outro: 8 }),
});
export type EditorialRhythm = z.infer<typeof editorialRhythmSchema>;
export type EditorialBeats = EditorialRhythm["beats"];
export const defaultEditorialRhythm: EditorialRhythm = {
  enabled: false, bpm: 120, firstBeatMs: 0, syncOffsetMs: 0,
  beats: { intro: 4, board: 4, detail: 4, outro: 8 },
};

export const editorialBrandAligns = ["left", "center", "right"] as const;
export type EditorialBrandAlign = (typeof editorialBrandAligns)[number];
const editorialBrandingSchema = z.object({
  enabled: z.boolean().default(false),
  name: z.string().max(50).default(""),
  align: z.enum(editorialBrandAligns).default("left"),
  divider: z.boolean().default(false),
});
export type EditorialBranding = z.infer<typeof editorialBrandingSchema>;
export const disabledEditorialBranding: EditorialBranding = { enabled: false, name: "", align: "left", divider: false };
/** V2 projects saved before Task 2B.01e keep the previous BALANS + divider footer. */
export const legacyEditorialBranding: EditorialBranding = { enabled: true, name: "BALANS", align: "left", divider: true };

/** Branding is only rendered when it is enabled and the trimmed name is not empty. */
export function editorialBrandName(branding?: EditorialBranding) {
  return branding?.enabled ? branding.name.trim() : "";
}

const editorialMediaSchema = sceneSchema.pick({ durationMs: true, trimMs: true, fit: true, focusX: true, focusY: true, zoom: true }).extend({
  assetId: id.optional(), endMs: duration.optional(), volume: gain, scale: z.number().min(1).max(3),
  durationMs: z.number().int().min(minEditorialSceneMs).max(60_000),
});
const editorialSchema = z.object({
  subtitle: z.string().max(160),
  intro: editorialMediaSchema,
  board: editorialMediaSchema.extend({ title: z.string().max(100), caption: z.string().max(160) }),
  items: z.array(z.object({
    id, name: z.string().max(100), description: z.string().max(160), media: editorialMediaSchema,
  })).max(maxEditorialMaterials).refine((items) => new Set(items.map((item) => item.id)).size === items.length),
  outro: z.object({
    title: z.string().max(100), cta: z.string().max(160), durationMs: z.number().int().min(minEditorialSceneMs).max(60_000),
    branding: editorialBrandingSchema.optional(),
  }),
  music: z.object({
    startMs: z.number().int().min(0).max(86_400_000), fadeInMs: z.number().int().min(0).max(60_000), fadeOutMs: z.number().int().min(0).max(60_000),
    rhythm: editorialRhythmSchema.optional(),
  }),
});
export type EditorialSettings = z.infer<typeof editorialSchema>;
export type EditorialMedia = z.infer<typeof editorialMediaSchema>;

export function newEditorialMedia(durationMs = 2000): EditorialMedia {
  return { durationMs, fit: "cover", focusX: 50, focusY: 50, trimMs: 0, volume: 0, zoom: true, scale: 1 };
}

export function newEditorialSettings(): EditorialSettings {
  return {
    subtitle: "", intro: newEditorialMedia(2400),
    board: { ...newEditorialMedia(2400), fit: "contain", title: "", caption: "" },
    items: [], outro: { title: "Сохраните подборку", cta: "", durationMs: 3000 },
    music: { startMs: 0, fadeInMs: 300, fadeOutMs: 600 },
  };
}

export function newEditorialSettingsV2(): EditorialSettings {
  return {
    subtitle: "", intro: newEditorialMedia(2400),
    board: { ...newEditorialMedia(2000), fit: "cover", title: "", caption: "" },
    items: [],
    outro: { title: "Сохраните подборку", cta: "", durationMs: 3000, branding: { ...disabledEditorialBranding } },
    music: { startMs: 0, fadeInMs: 300, fadeOutMs: 600,
      rhythm: { ...defaultEditorialRhythm, beats: { ...defaultEditorialRhythm.beats } } },
  };
}

export const interiorSceneKinds = ["space", "detail", "perspective", "atmosphere"] as const;
export type InteriorSceneKind = (typeof interiorSceneKinds)[number];
export const interiorMotions = ["still", "zoom-in", "zoom-out", "pan-x", "pan-y"] as const;
export type InteriorMotion = (typeof interiorMotions)[number];
export const interiorMotionIntensities = ["soft", "medium", "strong"] as const;
export type InteriorMotionIntensity = (typeof interiorMotionIntensities)[number];
export const interiorSceneLabels: Record<InteriorSceneKind, string> = {
  space: "Общий вид", detail: "Деталь", perspective: "Перспектива", atmosphere: "Атмосфера",
};
export const minInteriorSceneMs = 1200;
export const maxInteriorSceneMs = 20_000;
export const maxInteriorScenes = 20;
export const interiorDefaults = {
  cover: 2400, space: 2600, detail: 2000, perspective: 3200, atmosphere: 4000, outro: 2600,
} as const;

const interiorMediaSchema = z.object({
  assetId: id.optional(),
  durationMs: z.number().int().min(minInteriorSceneMs).max(maxInteriorSceneMs),
  trimMs: z.number().int().min(0).max(86_400_000).default(0),
  endMs: duration.optional(),
  fit: z.enum(["cover", "contain"]).default("cover"),
  focusX: z.number().min(0).max(100).default(50),
  focusY: z.number().min(0).max(100).default(50),
  scale: z.number().min(1).max(3).default(1),
  motion: z.enum(interiorMotions).default("still"),
  motionIntensity: z.enum(interiorMotionIntensities).optional(),
  volume: gain.default(0),
});
export type InteriorMedia = z.infer<typeof interiorMediaSchema>;

const interiorSceneSchema = z.object({
  id,
  kind: z.enum(interiorSceneKinds),
  media: interiorMediaSchema,
  second: interiorMediaSchema.optional(),
  caption: z.string().max(120).default(""),
});
export type InteriorScene = z.infer<typeof interiorSceneSchema>;

const interiorRhythmBeatsSchema = z.object({
  cover: editorialBeatCountSchema.default(4),
  space: editorialBeatCountSchema.default(4),
  detail: editorialBeatCountSchema.default(3),
  perspective: editorialBeatCountSchema.default(4),
  atmosphere: editorialBeatCountSchema.default(6),
  outro: editorialBeatCountSchema.default(4),
});
const interiorRhythmSchema = z.object({
  enabled: z.boolean().default(false),
  bpm: z.number().min(50).max(180)
    .refine((value) => Math.abs(value * 10 - Math.round(value * 10)) < 1e-9, "BPM — с точностью до 0,1.")
    .default(96),
  firstBeatMs: z.number().int().min(0).max(86_400_000).default(0),
  syncOffsetMs: z.number().int().min(-250).max(250)
    .refine((value) => value % 10 === 0, "Смещение — с шагом 10 мс.")
    .default(0),
  beats: interiorRhythmBeatsSchema,
});
export type InteriorRhythm = z.infer<typeof interiorRhythmSchema>;
export const defaultInteriorRhythm: InteriorRhythm = {
  enabled: false, bpm: 96, firstBeatMs: 0, syncOffsetMs: 0,
  beats: { cover: 4, space: 4, detail: 3, perspective: 4, atmosphere: 6, outro: 4 },
};

export const interiorCoverThemes = ["light", "dark"] as const;
export type InteriorCoverTheme = (typeof interiorCoverThemes)[number];
export const interiorCoverStyles = ["editorial", "minimal", "pure"] as const;
export type InteriorCoverStyle = (typeof interiorCoverStyles)[number];
export const interiorCoverAppearances = ["instant", "fade"] as const;
export type InteriorCoverAppearance = (typeof interiorCoverAppearances)[number];
export const interiorCoverDefaults = {
  divider: true, theme: "light" as const, veilIntensity: 100,
  style: "editorial" as const, textAppearance: "fade" as const,
};
export const minInteriorCoverMs = 1500;

const interiorSchema = z.object({
  cover: z.object({
    enabled: z.boolean().default(true),
    media: interiorMediaSchema,
    metadataVersion: z.union([z.literal(1), z.literal(2)]).default(1),
    eyebrow: z.string().max(40).default("Частный интерьер"),
    title: z.string().max(100).default(""),
    /* Legacy string metadata. Kept for projects saved before Task 2B.02b. */
    area: z.string().max(40).default(""),
    location: z.string().max(60).default(""),
    project: z.string().max(80).default(""),
    objectType: z.string().max(40).default(""),
    showObjectType: z.boolean().default(true),
    city: z.string().max(60).default(""),
    areaM2: z.number().min(0).max(100_000).nullable().default(null),
    projectName: z.string().max(80).default(""),
    style: z.enum(interiorCoverStyles).default(interiorCoverDefaults.style),
    textAppearance: z.enum(interiorCoverAppearances).default(interiorCoverDefaults.textAppearance),
    divider: z.boolean().default(interiorCoverDefaults.divider),
    theme: z.enum(interiorCoverThemes).default(interiorCoverDefaults.theme),
    veilIntensity: z.number().int().min(0).max(100)
      .refine((value) => value % 5 === 0, "Интенсивность вуали — с шагом 5%.")
      .default(interiorCoverDefaults.veilIntensity),
  }),
  scenes: z.array(interiorSceneSchema).max(maxInteriorScenes),
  outro: z.object({
    enabled: z.boolean().default(false),
    phrase: z.string().max(100).default(""),
    media: interiorMediaSchema.optional(),
    branding: editorialBrandingSchema.optional(),
  }),
  music: z.object({
    startMs: z.number().int().min(0).max(86_400_000).default(0),
    fadeInMs: z.number().int().min(0).max(60_000).default(300),
    fadeOutMs: z.number().int().min(0).max(60_000).default(600),
    rhythm: interiorRhythmSchema.optional(),
  }),
});
export type InteriorSettings = z.infer<typeof interiorSchema>;
export type InteriorCover = InteriorSettings["cover"];

type InteriorMediaPreset = InteriorSceneKind | "cover" | "outro";

export function newInteriorMedia(preset: InteriorMediaPreset = "space"): InteriorMedia {
  const base: InteriorMedia = {
    durationMs: interiorDefaults[preset], fit: "cover", focusX: 50, focusY: 50,
    scale: 1, motion: "still", motionIntensity: "soft", trimMs: 0, volume: 0,
  };
  if (preset === "cover") return { ...base, focusY: 42, motion: "zoom-in" };
  if (preset === "space") return { ...base, focusY: 46, motion: "zoom-out" };
  if (preset === "detail") return { ...base, focusX: 55, scale: 1.6 };
  if (preset === "perspective") return { ...base, focusY: 34 };
  if (preset === "atmosphere") return { ...base, motion: "zoom-in" };
  return { ...base, focusY: 72, scale: 1.12, motion: "zoom-in", motionIntensity: undefined };
}

export function newInteriorScene(kind: InteriorSceneKind, assetId?: string): InteriorScene {
  const media = newInteriorMedia(kind);
  return {
    id: crypto.randomUUID(), kind,
    media: assetId ? { ...media, assetId } : media,
    ...(kind === "perspective" ? { second: { ...newInteriorMedia("space"), focusX: 72, focusY: 64 } } : {}),
    caption: "",
  };
}

export function newInteriorSettings(): InteriorSettings {
  return {
    cover: {
      enabled: true, media: newInteriorMedia("cover"), metadataVersion: 2, eyebrow: "",
      title: "", area: "", location: "", project: "",
      objectType: "Частный интерьер", showObjectType: false, city: "", areaM2: null, projectName: "",
      style: interiorCoverDefaults.style, textAppearance: interiorCoverDefaults.textAppearance,
      divider: interiorCoverDefaults.divider, theme: interiorCoverDefaults.theme,
      veilIntensity: interiorCoverDefaults.veilIntensity,
    },
    scenes: [],
    outro: { enabled: false, phrase: "", media: newInteriorMedia("outro"), branding: { ...disabledEditorialBranding } },
    music: { startMs: 0, fadeInMs: 300, fadeOutMs: 600,
      rhythm: { ...defaultInteriorRhythm, beats: { ...defaultInteriorRhythm.beats } } },
  };
}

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
  motionTemplateId: z.enum(["clay-story", "materials-composition", materialsV2Template, editorialTemplate, editorialV2Template, interiorTemplate]), motionTemplateVersion: z.literal(1),
  videoTemplateId: z.enum(["educational", "materials-composition", materialsV2Template, editorialTemplate, editorialV2Template, interiorTemplate]), visualStyleId: z.literal("original"),
  brandingProfileId: z.literal("balans"),
  preset: z.enum(["vertical", "vertical60", "square", "portrait", "landscape"]),
  title: z.string().max(160), outro: z.string().max(180),
  assets: z.array(assetSchema).max(119 + maxEditorialMaterials + 2).refine((list) => new Set(list.map((item) => item.id)).size === list.length),
  scenes: z.array(sceneSchema).max(100).refine((list) => new Set(list.map((item) => item.id)).size === list.length),
  narration: audioSchema.nullable(), music: audioSchema.nullable(), captions: z.array(captionSchema).max(1500),
  materials: materialsSchema.optional(),
  editorial: editorialSchema.optional(),
  interior: interiorSchema.optional(),
  sceneProject: sceneProjectSchema.optional(),
}).refine((value) => JSON.stringify(value).length <= 200_000)
  .refine((value) => value.motionTemplateId === editorialTemplate || value.motionTemplateId === editorialV2Template
    ? Boolean(value.editorial) && value.preset === "vertical"
    : value.motionTemplateId === interiorTemplate
    ? Boolean(value.interior) && value.preset === "vertical"
    : value.motionTemplateId === materialsV2Template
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

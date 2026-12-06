import { z } from "zod";
import { editorialTheme, motionDesign, sceneThemes } from "./motion-design.ts";

export const sceneFormat = { width: 1080, height: 1920, fps: 30 } as const;
export const statuses = ["Draft", "Approved", "Archived"] as const;
const draft = { version: 1, status: statuses[0] } as const;
const mediaKinds = ["image", "video"] as const;
const title = { label: "Заголовок", max: 100, required: false };
const description = { label: "Подпись", max: 160, required: false };
const media = { label: "Медиа", kinds: mediaKinds, fits: ["cover", "contain"] as const, box: [0, 0, 1080, 1920] as const };
const full = { ...media, fits: ["cover"] as const };
const { mediaY } = editorialTheme;
const { cinema } = motionDesign;

export const layouts = {
  F01: { ...draft, title: "Full Bleed", media: { main: full }, text: {}, params: z.strictObject({}) },
  F02: { ...draft, title: "Caption",
    media: { main: full },
    text: { title: { ...title, label: "Заголовок", max: 65, required: true }, description: { ...description, label: "Подпись", max: 40 } },
    params: z.strictObject({
      appearance: z.enum(["clean", "gradient", "panel"]).default("gradient"),
      alignment: z.enum(["left", "center"]).default("left"),
      textColor: z.enum(["light", "dark"]).default("light"),
    }),
  },
  E02: { ...draft, title: "Cinema",
    media: { main: { ...media, fits: ["contain"] as const, box: [0, cinema.mediaY, 1080, cinema.mediaHeight] as const, landscape: true } },
    text: { title, description }, params: z.strictObject({}) },
  S01: { ...draft, title: "Duo",
    media: { main: { ...full, label: "Верхнее медиа", box: [0, 0, 1080, 960] as const },
      detail: { ...full, label: "Нижнее медиа", box: [0, 960, 1080, 960] as const } },
    text: {}, params: z.strictObject({}) },
  M01: { ...draft, title: "Material Editorial",
    media: { main: { ...media, box: [0, mediaY, 1080, 1920 - mediaY] as const } },
    text: { title: { ...title, label: "Название", required: true }, description: { ...description, label: "Описание" } },
    params: z.strictObject({ index: z.int().min(1).max(20).default(1), count: z.int().min(1).max(20).default(1) })
      .refine(({ index, count }) => index <= count, "Номер материала должен входить в общее количество."),
  },
} as const;

export type LayoutId = keyof typeof layouts;
export type MediaDefinition = {
  label: string; kinds: typeof mediaKinds; fits: readonly SceneMedia["fit"][];
  box: readonly [number, number, number, number]; landscape?: boolean;
};
export type TextDefinition = { label: string; max: number; required: boolean };
export function mediaDefinitions(layoutId: LayoutId): Record<string, MediaDefinition> { return layouts[layoutId].media; }
export function textDefinitions(layoutId: LayoutId): Record<string, TextDefinition> { return layouts[layoutId].text; }

export const motions = {
  static: { ...draft, title: "Static", needsCover: false },
  "zoom-in": { ...draft, title: "Slow Zoom In", needsCover: true },
  "zoom-out": { ...draft, title: "Slow Zoom Out", needsCover: true },
  "pan-x": { ...draft, title: "Pan X", needsCover: true },
  "pan-y": { ...draft, title: "Pan Y", needsCover: true },
  reveal: { ...draft, title: "Mask Reveal", needsCover: false },
} as const;

export const transitions = {
  cut: { title: "Cut", frames: 0 },
  crossfade: { title: "Crossfade", frames: 12 },
  reveal: { title: "Mask Reveal", frames: 12 },
} as const;

const frameCount = z.int().min(1).max(1800);
export const sceneMediaSchema = z.strictObject({
  assetId: z.string().min(1).max(100),
  fit: z.enum(["cover", "contain"]), focusX: z.number().min(0).max(100), focusY: z.number().min(0).max(100),
  scale: z.number().min(1).max(3), trimInFrames: z.int().nonnegative().default(0),
});
export const sceneContractBase = z.strictObject({
  id: z.string().min(1).max(100),
  schemaVersion: z.literal(1),
  layoutId: z.enum(Object.keys(layouts) as [LayoutId, ...LayoutId[]]),
  themeId: z.literal("editorial"),
  mediaSlots: z.record(z.string(), sceneMediaSchema),
  textSlots: z.record(z.string(), z.string().max(160)),
  motion: z.record(z.string(), z.enum(Object.keys(motions) as [MotionId, ...MotionId[]])),
  transition: z.discriminatedUnion("id", [
    z.strictObject({ id: z.literal("cut") }),
    z.strictObject({ id: z.enum(["crossfade", "reveal"]), durationInFrames: frameCount.min(2) }),
  ]),
  durationInFrames: frameCount,
  layoutParams: z.record(z.string(), z.unknown()).default({}),
});
export const sceneContract = sceneContractBase.superRefine((scene, context) => {
  const mediaSlots = mediaDefinitions(scene.layoutId);
  const textSlots = textDefinitions(scene.layoutId);
  const report = (path: string[], message: string) => context.addIssue({ code: "custom", path, message });
  for (const [name, definition] of Object.entries(mediaSlots)) {
    const slot = scene.mediaSlots[name];
    const motion = motions[scene.motion[name] ?? "static"];
    if (!slot) report(["mediaSlots", name], `Добавьте «${definition.label}».`);
    else if (!definition.fits.includes(slot.fit)) report(["mediaSlots", name], `Для «${definition.label}» недоступно это кадрирование.`);
    else if (motion.needsCover && slot.fit !== "cover") report(["motion", name], "Для зума и панорамы выберите заполнение кадра.");
    else if (definition.landscape && slot.scale !== 1) report(["mediaSlots", name], "Cinema сохраняет изображение целиком при масштабе 1×.");
  }
  for (const [name, definition] of Object.entries(textSlots)) {
    const text = scene.textSlots[name] ?? "";
    if ((definition.required && !text.trim()) || text.length > definition.max) {
      report(["textSlots", name], `«${definition.label}» — ${definition.required ? "от 1 до" : "до"} ${definition.max} символов.`);
    }
  }
  for (const name of Object.keys(scene.mediaSlots)) if (!Object.hasOwn(mediaSlots, name)) report(["mediaSlots", name], "Неизвестный медиа-слот.");
  for (const name of Object.keys(scene.motion)) if (!Object.hasOwn(mediaSlots, name)) report(["motion", name], "Неизвестный медиа-слот.");
  for (const name of Object.keys(scene.textSlots)) if (!Object.hasOwn(textSlots, name)) report(["textSlots", name], "Неизвестный текстовый слот.");
  const params = layouts[scene.layoutId].params.safeParse(scene.layoutParams);
  if (!params.success) for (const issue of params.error.issues) report(["layoutParams", ...issue.path.map(String)], issue.message);
});

export type MotionId = keyof typeof motions;
export type SceneMedia = z.infer<typeof sceneMediaSchema>;
export type SceneSpec = z.infer<typeof sceneContract>;
export type ApprovalStatus = typeof statuses[number];
export const themes = sceneThemes;

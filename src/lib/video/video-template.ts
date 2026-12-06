import { z } from "zod";
import { demoScene } from "./scene-demo.ts";
import { layouts, mediaDefinitions, motions, sceneContract, sceneMediaSchema, type SceneSpec } from "./scene-registry.ts";

const frame = z.int().min(1).max(2_147_483_646);
const sceneDefaults = sceneContract.safeExtend({
  mediaSlots: z.record(z.string(), sceneMediaSchema),
});
const templateScene = z.object({
  scene: z.custom<Omit<SceneSpec, "mediaSlots"> & {
    mediaSlots: Record<string, Omit<SceneSpec["mediaSlots"][string], "assetId">>;
  }>((value) => Boolean(value && typeof value === "object")),
  layoutVersion: z.literal(1),
  motionVersions: z.record(z.string(), z.literal(1)),
}).superRefine(({ scene, layoutVersion, motionVersions }, ctx) => {
  const shape = z.object({ mediaSlots: z.record(z.string(), sceneMediaSchema.omit({ assetId: true })) }).safeParse(scene);
  if (!shape.success) {
    ctx.addIssue({ code: "custom", message: "Проверьте параметры медиа-слотов." });
    return;
  }
  const parsed = sceneDefaults.safeParse({
    ...scene, mediaSlots: Object.fromEntries(Object.entries(shape.data.mediaSlots).map(([id, slot]) => [id, { ...slot, assetId: "unassigned" }])),
  });
  if (!parsed.success) {
    for (const issue of parsed.error.issues) ctx.addIssue({ code: "custom", path: issue.path, message: issue.message });
    return;
  }
  const { layoutId, motion } = parsed.data;
  if (layoutVersion !== layouts[layoutId].version || Object.keys(motionVersions).length !== Object.keys(shape.data.mediaSlots).length ||
    Object.keys(shape.data.mediaSlots).some((slot) => motionVersions[slot] !== motions[motion[slot] ?? "static"].version)) {
    ctx.addIssue({ code: "custom", message: "Версия макета или движения недоступна." });
  }
});
export const videoTemplateDefinition = z.object({
  schemaVersion: z.literal(1), experimental: z.boolean(), scenes: z.array(templateScene).min(1).max(30),
}).refine(({ scenes }) => new Set(scenes.map(({ scene }) => scene.id)).size === scenes.length)
  .refine(({ scenes }) => sceneTimelineLength(scenes.map(({ scene }) => scene)) <= 5400, "Ролик должен быть не длиннее трёх минут.");
export type TemplateDefinition = z.infer<typeof videoTemplateDefinition>;

export const sceneProjectSchema = z.object({
  templateId: z.uuid(), version: frame,
  scenes: z.array(sceneContract).min(1).max(30)
    .refine((scenes) => new Set(scenes.map(({ id }) => id)).size === scenes.length),
});
export const templateRecordSchema = z.object({
  id: z.uuid(), title: z.string().trim().min(1).max(160), version: frame,
  archived: z.boolean(), definition: videoTemplateDefinition,
});
export type TemplateRecord = z.infer<typeof templateRecordSchema>;
export const approvalMapSchema = z.record(z.string(), z.enum(["Draft", "Approved", "Archived"]));
export type ApprovalMap = z.infer<typeof approvalMapSchema>;

export function sceneTimelineLength(scenes: Pick<SceneSpec, "durationInFrames" | "transition">[]) {
  return scenes.reduce((total, scene, i) => {
    const overlap = Math.floor(Math.min(scenes[i - 1]?.durationInFrames ?? 0, scene.durationInFrames) / 2);
    return total + scene.durationInFrames - (overlap < 2 || scene.transition.id === "cut" ? 0 : Math.min(overlap, scene.transition.durationInFrames));
  }, 0);
}

export function toDefinition(scenes: SceneSpec[], experimental: boolean): TemplateDefinition {
  return {
    schemaVersion: 1, experimental, scenes: scenes.map(({ mediaSlots, ...scene }) => ({
      layoutVersion: layouts[scene.layoutId].version,
      motionVersions: Object.fromEntries(Object.keys(mediaSlots).map((id) => [id, motions[scene.motion[id] ?? "static"].version])),
      scene: { ...scene, mediaSlots: Object.fromEntries(Object.entries(mediaSlots).map(([id, slot]) => {
        const { assetId, ...settings } = slot;
        void assetId;
        return [id, { ...settings, trimInFrames: 0 }];
      })) },
    })),
  };
}

export function templateScenes(definition: TemplateDefinition, test: boolean): SceneSpec[] {
  return definition.scenes.map(({ scene }) => ({
    ...structuredClone(scene),
    mediaSlots: Object.fromEntries(Object.entries(scene.mediaSlots).map(([key, slot]) => [key, { ...slot, assetId: test ? "palette" : "unassigned" }])),
  }));
}

export function approvalBlockers(definition: TemplateDefinition, approvals: ApprovalMap) {
  const keys = new Map<string, string>();
  for (const { scene, layoutVersion, motionVersions } of definition.scenes) {
    keys.set(`layout:${scene.layoutId}:v${layoutVersion}`, layouts[scene.layoutId].title);
    for (const slot of Object.keys(mediaDefinitions(scene.layoutId))) {
      const motion = scene.motion[slot] ?? "static";
      keys.set(`motion:${motion}:v${motionVersions[slot]}`, motions[motion].title);
    }
  }
  return [...keys].flatMap(([key, title]) => {
    const status = approvals[key] ?? "Draft";
    return status === "Archived" || (status === "Draft" && !definition.experimental) ? [`${title} · ${status}`] : [];
  });
}

export function systemStarter(id: string) {
  const kinds = id === "clay-story" ? ["F01", "F01", "E02"] as const
    : ["F01", "E02", "M01", "M01", "M01", "M01", "M01", "E02"] as const;
  return kinds.map((layout, index) => {
    const scene = demoScene(layout, `scene-${index + 1}`);
    return { ...scene, durationInFrames: index === 0 ? 72 : 54 };
  });
}

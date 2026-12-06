import { z } from "zod";
import { demoScene } from "./scene-demo.ts";
import { layouts, mediaDefinitions, motions, sceneContract, sceneContractBase, sceneMediaSchema, type SceneSpec } from "./scene-registry.ts";

const frame = z.int().min(1).max(2_147_483_646);
const templateScene = z.object({
  scene: sceneContractBase.extend({ mediaSlots: z.record(z.string(), sceneMediaSchema.omit({ assetId: true })) }),
  layoutVersion: z.literal(1),
  motionVersions: z.record(z.string(), z.literal(1)),
}).superRefine(({ scene, layoutVersion, motionVersions }, ctx) => {
  const parsed = sceneContract.safeParse({
    ...scene, mediaSlots: Object.fromEntries(Object.entries(scene.mediaSlots).map(([id, slot]) => [id, { ...slot, assetId: "unassigned" }])),
  });
  if (!parsed.success) {
    for (const issue of parsed.error.issues) ctx.addIssue({ code: "custom", path: issue.path, message: issue.message });
    return;
  }
  const { layoutId, motion } = parsed.data;
  if (layoutVersion !== layouts[layoutId].version || Object.keys(motionVersions).length !== Object.keys(scene.mediaSlots).length ||
    Object.keys(scene.mediaSlots).some((slot) => motionVersions[slot] !== motions[motion[slot] ?? "static"].version)) {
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
  const recipe = id === "clay-story" ? [["F01", 90], ["F01", 90], ["E02", 60]] as const
    : id === "material-editorial" || id === "material-editorial-v2" ? [["E02", 72], ["E02", 72], ...sampleScenes(3, 60), ["E02", 90]] as const
    : id === "materials-composition-2" ? [["F01", 36], ["E02", 36], ...sampleScenes(6, 36), ["E02", 72], ["F01", 18]] as const
    : [["F01", 45], ["F01", 90], ["E02", 75], ...sampleScenes(6, 27)] as const;
  return recipe.map(([layout, durationInFrames], index) => {
    const scene = demoScene(layout, `scene-${index + 1}`);
    return { ...scene, durationInFrames, transition: { id: "cut" as const } };
  });
}

function sampleScenes(count: number, frames: number) {
  return Array.from({ length: count }, () => ["M01", frames] as const);
}

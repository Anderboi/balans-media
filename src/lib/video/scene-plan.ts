import type { EditAudio, EditPlan } from "./edit-plan.ts";
import type { FittedText } from "./editorial-plan.ts";
import { type VideoAsset } from "./model.ts";
import { layouts, mediaDefinitions, sceneContract, sceneFormat, type SceneMedia, type SceneSpec } from "./scene-registry.ts";

export const universalTemplate = "universal-scene";
export type ResolvedSlot = SceneMedia & { kind: "image" | "video"; dimensions?: VideoAsset["dimensions"] };
export type CompiledScene = Omit<SceneSpec, "mediaSlots"> & {
  mediaSlots: Record<string, ResolvedSlot>;
  from: number;
  overlap: number;
  fitted?: Record<string, FittedText>;
};

export function compileSceneTimeline(input: readonly unknown[], assets: readonly VideoAsset[], audio: EditAudio[] = []): EditPlan {
  const { fps } = sceneFormat;
  const byId = new Map(assets.map((asset) => [asset.id, asset]));
  const scenes: CompiledScene[] = [];
  const issues: EditPlan["issues"] = [];
  const ids = new Set<string>();
  let end = 0;
  const error = (message: string) => issues.push({ level: "error", message });
  if (!input.length) error("Добавьте хотя бы одну сцену.");

  for (const [index, raw] of input.entries()) {
    const prefix = `Сцена ${index + 1}`;
    const parsed = sceneContract.safeParse(raw);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) error(`${prefix} · ${issue.path.join(".")} — ${issue.message}`);
      continue;
    }
    const scene = parsed.data;
    if (ids.has(scene.id)) {
      error(`${prefix} — повторяется идентификатор сцены.`);
      continue;
    }
    ids.add(scene.id);
    const mediaSlots: Record<string, ResolvedSlot> = {};
    for (const [id, definition] of Object.entries(mediaDefinitions(scene.layoutId))) {
      const slot = scene.mediaSlots[id];
      const asset = byId.get(slot.assetId);
      if (!asset || asset.kind === "audio" || !definition.kinds.includes(asset.kind)) {
        error(`${prefix} · ${definition.label} — нужен поддерживаемый фото- или видеофайл.`);
        continue;
      }
      if (definition.landscape && (!asset.dimensions || asset.dimensions.width <= asset.dimensions.height)) {
        error(`${prefix} · ${definition.label} — Cinema требует горизонтальный исходник.`);
      }
      if (asset.kind === "video" && slot.trimInFrames + scene.durationInFrames > Math.floor((asset.durationMs ?? 0) * fps / 1000)) {
        error(`${prefix} · ${definition.label} — клип короче сцены с учётом обрезки.`);
      }
      mediaSlots[id] = { ...slot, kind: asset.kind, dimensions: asset.dimensions };
    }
    const previous = scenes.at(-1);
    const requested = scene.transition.id === "cut" ? 0 : scene.transition.durationInFrames;
    const available = previous ? Math.floor(Math.min(previous.durationInFrames, scene.durationInFrames) / 2) : 0;
    const overlap = available >= 2 ? Math.min(requested, available) : 0;
    if (previous && requested > overlap) issues.push({ level: "warning", message: `${prefix} — переход сокращён до ${overlap} кадр.` });
    const layoutParams = layouts[scene.layoutId].params.parse(scene.layoutParams);
    scenes.push({ ...scene, mediaSlots, layoutParams, from: end - overlap, overlap });
    end += scene.durationInFrames - overlap;
  }
  if (end > 180 * fps) error("Сократите ролик до трёх минут.");

  return {
    ...sceneFormat, schemaVersion: 1, template: { id: universalTemplate, version: 1 },
    title: "Motion Lab", brandingProfileId: "balans", duration: Math.max(1, end),
    universal: scenes, scenes: [], audio: audio.filter((track) => track.from < end)
      .map((track) => ({ ...track, duration: Math.min(track.duration, end - track.from) })), captions: [], issues,
  };
}

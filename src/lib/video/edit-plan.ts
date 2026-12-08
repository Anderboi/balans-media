import { editorialTemplate, editorialV2Template, exportPresets, interiorTemplate, materialsV2Template, type ProjectScene, type VideoAsset, type VideoProject } from "./model.ts";
import { buildEditorialPlan, buildEditorialPlanV2, type EditorialPlan } from "./editorial-plan.ts";
import { buildInteriorPlan, type InteriorPlan } from "./interior-plan.ts";
import { buildMaterialsSequence } from "./materials-edit.ts";
import { buildMaterialsV2, type MaterialsV2Plan } from "./materials-v2.ts";
import { defaultMaterialsFonts, type MaterialsFonts } from "./fonts.ts";
import type { CompiledScene, universalTemplate } from "./scene-plan.ts";
import { compileSceneTimeline } from "./scene-plan.ts";

export type PlanIssue = { level: "warning" | "error"; message: string };
export type EditScene = {
  id: string; assetId: string | null; kind: "video" | "image" | "outro"; title: string;
  from: number; duration: number; trim: number; mediaFrames: number; overlap: number;
  fit: ProjectScene["fit"]; focusX: number; focusY: number; zoom: boolean; loop: boolean;
  label?: string; scale?: readonly [number, number]; transitionFrom?: number; volume?: number; revealFrames?: number;
  secondary?: {
    assetId: string; kind: "video" | "image"; fit: ProjectScene["fit"];
    focusX: number; focusY: number; scale: number; trim: number; volume: number;
  };
};
export type EditAudio = {
  role: "narration" | "music" | "sfx"; assetId: string; from: number; duration: number; fade: number; gain: number; label?: string;
  trim?: number; fadeIn?: number; dips?: number[]; dipFrames?: number;
};
export type EditPlan = {
  schemaVersion: 1;
  template: { id: VideoProject["motionTemplateId"] | typeof universalTemplate; version: 1 };
  width: number; height: number; fps: number; duration: number;
  title: string; brandingProfileId: "balans";
  scenes: EditScene[]; audio: EditAudio[]; captions: { text: string; from: number; to: number }[];
  issues: PlanIssue[];
  hookUntil?: number; titleTone?: "light" | "dark"; fonts?: MaterialsFonts;
  materialsV2?: MaterialsV2Plan;
  editorial?: EditorialPlan;
  interior?: InteriorPlan;
  universal?: CompiledScene[];
};

export const maxEditSeconds = 180;

function buildClaySequence(project: VideoProject, fps: number, assets: Map<string, VideoProject["assets"][number]>, issues: PlanIssue[]) {
  const frames = (ms: number) => Math.round(ms * fps / 1000);
  const scenes: EditScene[] = [];
  let end = 0;

  for (const [index, scene] of project.scenes.entries()) {
    const asset = assets.get(scene.assetId);
    const label = "Сцена " + (index + 1);
    if (!asset || asset.kind === "audio") {
      issues.push({ level: "error", message: label + ": выберите изображение или клип." });
      continue;
    }
    const duration = Math.max(1, frames(scene.durationMs));
    const trim = asset.kind === "video" ? frames(scene.trimMs) : 0;
    const available = asset.kind === "video" ? Math.floor((asset.durationMs ?? 0) * fps / 1000) - trim : duration;
    if (available < 1) {
      issues.push({ level: "error", message: label + ": начало обрезки выходит за длительность файла." });
      continue;
    }
    const loop = asset.kind === "video" && scene.lengthMode === "loop" && duration > available;
    const sceneDuration = loop ? duration : Math.min(duration, available);
    if (sceneDuration < duration) issues.push({ level: "warning", message: label + ": сокращена до длины клипа. Можно выбрать повтор." });
    const before = scenes.at(-1);
    const overlap = before && scene.transition === "fade"
      ? Math.min(frames(350), Math.floor(before.duration / 2), Math.floor(sceneDuration / 2)) : 0;
    scenes.push({
      id: scene.id, assetId: asset.id, kind: asset.kind, title: scene.title, duration: sceneDuration,
      from: end - overlap, trim, mediaFrames: Math.min(available, sceneDuration), overlap,
      fit: scene.fit, focusX: scene.focusX, focusY: scene.focusY, zoom: scene.zoom, loop,
    });
    end += sceneDuration - overlap;
  }

  if (!scenes.length) issues.push({ level: "error", message: "Добавьте хотя бы одну сцену с исходником." });
  if (project.outro.trim() && scenes.length) {
    scenes.push({ id: "outro", assetId: null, kind: "outro", title: project.outro, from: end, duration: fps * 2,
      trim: 0, mediaFrames: 0, overlap: 0, fit: "contain", focusX: 50, focusY: 50, zoom: false, loop: false });
    end += fps * 2;
  }
  if (end > fps * maxEditSeconds) issues.push({ level: "error", message: "Сократите ролик до трёх минут." });
  return { scenes, end };
}

export function buildEditPlan(project: VideoProject): EditPlan {
  if (project.sceneProject) return { ...compileSceneTimeline(project.sceneProject.scenes, project.assets), title: project.title };
  if (project.motionTemplateId === editorialTemplate) return buildEditorialPlan(project);
  if (project.motionTemplateId === editorialV2Template) return buildEditorialPlanV2(project);
  if (project.motionTemplateId === interiorTemplate) return buildInteriorPlan(project);
  const { width, height, fps } = exportPresets[project.preset];
  const frames = (ms: number) => Math.round(ms * fps / 1000);
  const issues: PlanIssue[] = [];
  const assets = new Map(project.assets.map((asset) => [asset.id, asset]));
  const secondVersion = project.motionTemplateId === materialsV2Template;
  const materials = project.motionTemplateId !== "clay-story" ? project.materials : undefined;
  const v2 = secondVersion ? buildMaterialsV2(project, issues) : undefined;
  const sequence = v2 ?? (project.motionTemplateId === "materials-composition" ? buildMaterialsSequence(project, fps, issues) : undefined);
  const { scenes, end } = sequence
    ? { scenes: sequence.scenes, end: Math.max(0, ...sequence.scenes.map((scene) => scene.from + scene.duration)) }
    : buildClaySequence(project, fps, assets, issues);

  const audio: EditAudio[] = [];
  for (const role of ["narration", "music"] as const) {
    if (secondVersion && role === "narration") continue;
    const settings = project[role];
    if (!settings) continue;
    const asset = assets.get(settings.assetId);
    if (asset?.kind !== "audio" || !asset.durationMs) {
      issues.push({ level: "error", message: role === "music" ? "Не удалось определить длительность музыки." : "Не удалось определить длительность озвучки." });
      continue;
    }
    if (role === "narration" && frames(asset.durationMs) > end) {
      issues.push({ level: "warning", message: "Озвучка длиннее монтажа и будет обрезана. Увеличьте длительность сцен." });
    }
    const rhythmic = materials && role === "music";
    const trim = rhythmic ? frames(materials.firstBeatMs) : 0;
    const available = frames(asset.durationMs) - trim;
    if (rhythmic && available <= 0) issues.push({ level: "error", message: "Первая доля выходит за пределы музыкального файла." });
    else if (rhythmic && available < end) issues.push({ level: "warning", message: "Музыка закончится раньше ролика. Выберите более длинный трек или сдвиньте первую долю." });
    const duration = Math.min(end, available);
    if (duration > 0) audio.push({
      role, assetId: asset.id, from: 0, duration, gain: settings.gain,
      fade: Math.min(Math.floor(duration / 2), Math.round(fps * (secondVersion ? 0.6 : rhythmic && materials.finale !== "none" ? 0.75 : 0.25))),
      ...(rhythmic ? { trim, fadeIn: secondVersion ? 3 : 0, dips: scenes.filter(({ id }) => id.startsWith("sample-"))
        .map(({ transitionFrom, from }) => transitionFrom ?? from), dipFrames: Math.round(fps * 0.08) } : {}),
    });
  }

  if (v2) audio.push(...v2.effects);
  const captions = (secondVersion ? [] : project.captions).flatMap((caption) => {
    const from = frames(caption.startMs);
    const to = Math.min(end, Math.max(from + 1, frames(caption.endMs)));
    return from < to ? [{ text: caption.text, from, to }] : [];
  }).sort((a, b) => a.from - b.from || a.to - b.to);
  if (!secondVersion && captions.length !== project.captions.length) issues.push({ level: "warning", message: "Некоторые субтитры начинаются после конца ролика." });

  return {
    schemaVersion: 1, template: { id: project.motionTemplateId, version: project.motionTemplateVersion },
    width, height, fps, duration: Math.max(1, end), title: project.title,
    brandingProfileId: project.brandingProfileId, scenes, audio, captions, issues,
    ...(sequence ? { hookUntil: sequence.hookUntil, titleTone: materials?.tone ?? "light", fonts: materials?.fonts ?? defaultMaterialsFonts } : {}),
    ...(v2?.materialsV2 ? { materialsV2: v2.materialsV2 } : {}),
  };
}

export function planAssetIds(plan: EditPlan) {
  return [...new Set([
    ...plan.scenes.flatMap((scene) => scene.assetId ? [scene.assetId] : []),
    ...plan.scenes.flatMap((scene) => scene.secondary?.assetId ? [scene.secondary.assetId] : []),
    ...(plan.universal ?? []).flatMap((scene) => Object.values(scene.mediaSlots).map(({ assetId }) => assetId)),
    ...plan.audio.map((track) => track.assetId),
  ])];
}

export function missingAssets(plan: EditPlan, available: Readonly<Record<string, unknown>>) {
  return planAssetIds(plan).filter((id) => !Object.hasOwn(available, id));
}

export type MissingSource = {
  id: string;
  name: string;
  kind: VideoAsset["kind"] | "unknown";
  status: "unselected" | "unavailable";
  references: string[];
  action: string;
};

const audioLabels: Record<EditAudio["role"], string> = { narration: "Озвучка", music: "Музыка", sfx: "Звук" };

export function describeMissingSources(plan: EditPlan, available: Readonly<Record<string, unknown>>, assets: readonly VideoAsset[]): MissingSource[] {
  const missing = new Set(missingAssets(plan, available));
  if (!missing.size) return [];
  const references = new Map<string, Set<string>>();
  const kinds = new Map<string, VideoAsset["kind"]>();
  const add = (id: string, reference: string, kind?: VideoAsset["kind"]) => {
    if (!missing.has(id)) return;
    const list = references.get(id) ?? new Set<string>();
    list.add(reference);
    references.set(id, list);
    if (kind && !kinds.has(id)) kinds.set(id, kind);
  };
  plan.scenes.forEach((scene, index) => {
    if (scene.assetId) add(scene.assetId, scene.label ? `${index + 1} · ${scene.label}` : `Сцена ${index + 1}`,
      scene.kind === "outro" ? undefined : scene.kind);
    if (scene.secondary) add(scene.secondary.assetId, scene.label ? `${index + 1} · ${scene.label} · второе изображение` : `Сцена ${index + 1} · второе изображение`,
      scene.secondary.kind);
  });
  plan.universal?.forEach((scene, index) => {
    for (const slot of Object.values(scene.mediaSlots)) add(slot.assetId, `Сцена ${index + 1} · ${scene.layoutId}`, slot.kind);
  });
  plan.audio.forEach((track) => add(track.assetId, `Аудио · ${audioLabels[track.role]}`, "audio"));
  return [...missing].map((id) => {
    const asset = assets.find((entry) => entry.id === id);
    const unselected = id === "unassigned";
    return {
      id,
      name: unselected ? "Исходник не выбран" : asset?.name ?? `Исходник ${id.slice(0, 8)}`,
      kind: asset?.kind ?? kinds.get(id) ?? "unknown",
      status: unselected ? "unselected" : "unavailable",
      references: [...(references.get(id) ?? ["Общий план"])],
      action: unselected ? "Выберите файл в слоте."
        : asset?.relativePath ? "Восстановите доступ к рабочей папке или замените файл."
        : "Загрузите файл повторно или замените его.",
    };
  });
}

export function audioVolume(track: EditAudio, frame: number, narration: EditAudio | undefined) {
  const relative = frame - track.from;
  if (relative < 0 || relative >= track.duration) return 0;
  const fadeIn = track.fadeIn ?? track.fade;
  const attack = fadeIn ? relative / fadeIn : 1;
  const release = track.fade ? (track.duration - 1 - relative) / track.fade : 1;
  const level = Math.min(1, attack, release);
  const duck = track.role === "music" && narration?.gain && frame >= narration.from && frame < narration.from + narration.duration;
  const distance = Math.min(Infinity, ...(track.dips ?? []).map((cut) => Math.abs(frame - cut)));
  const rhythmicDip = track.dipFrames ? 0.8 + 0.2 * Math.min(1, distance / track.dipFrames) : 1;
  return level * track.gain * rhythmicDip * (duck ? 0.35 : 1);
}

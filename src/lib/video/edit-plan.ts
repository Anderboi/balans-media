import { exportPresets, type ProjectScene, type VideoProject } from "./model.ts";

type PlanIssue = { level: "warning" | "error"; message: string };
export type EditScene = {
  id: string; assetId: string | null; kind: "video" | "image" | "outro"; title: string;
  from: number; duration: number; trim: number; mediaFrames: number; overlap: number;
  fit: ProjectScene["fit"]; focusX: number; focusY: number; zoom: boolean; loop: boolean;
};
type EditAudio = { role: "narration" | "music"; assetId: string; from: number; duration: number; fade: number; gain: number };
export type EditPlan = {
  schemaVersion: 1;
  template: { id: "clay-story"; version: 1 };
  width: number; height: number; fps: number; duration: number;
  title: string; brandingProfileId: "balans";
  scenes: EditScene[]; audio: EditAudio[]; captions: { text: string; from: number; to: number }[];
  issues: PlanIssue[];
};

export const maxEditSeconds = 180;

export function buildEditPlan(project: VideoProject): EditPlan {
  const { width, height, fps } = exportPresets[project.preset];
  const frames = (ms: number) => Math.round(ms * fps / 1000);
  const issues: PlanIssue[] = [];
  const assets = new Map(project.assets.map((asset) => [asset.id, asset]));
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

  const audio: EditAudio[] = [];
  for (const role of ["narration", "music"] as const) {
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
    const duration = Math.min(end, frames(asset.durationMs));
    if (duration) audio.push({ role, assetId: asset.id, from: 0, duration, gain: settings.gain, fade: Math.min(Math.floor(duration / 2), Math.round(fps / 4)) });
  }

  const captions = project.captions.flatMap((caption) => {
    const from = frames(caption.startMs);
    const to = Math.min(end, Math.max(from + 1, frames(caption.endMs)));
    return from < to ? [{ text: caption.text, from, to }] : [];
  }).sort((a, b) => a.from - b.from || a.to - b.to);
  if (captions.length !== project.captions.length) issues.push({ level: "warning", message: "Некоторые субтитры начинаются после конца ролика." });

  return {
    schemaVersion: 1, template: { id: project.motionTemplateId, version: project.motionTemplateVersion },
    width, height, fps, duration: Math.max(1, end), title: project.title,
    brandingProfileId: project.brandingProfileId, scenes, audio, captions, issues,
  };
}

export function planAssetIds(plan: EditPlan) {
  return [...new Set([...plan.scenes.flatMap((scene) => scene.assetId ? [scene.assetId] : []), ...plan.audio.map((track) => track.assetId)])];
}

export function missingAssets(plan: EditPlan, available: Readonly<Record<string, unknown>>) {
  return planAssetIds(plan).filter((id) => !Object.hasOwn(available, id));
}

export function audioVolume(track: EditAudio, frame: number, narration: EditAudio | undefined) {
  const relative = frame - track.from;
  if (relative < 0 || relative >= track.duration) return 0;
  const level = track.fade ? Math.min(1, relative / track.fade, (track.duration - 1 - relative) / track.fade) : 1;
  const duck = track.role === "music" && narration?.gain && frame >= narration.from && frame < narration.from + narration.duration;
  return level * track.gain * (duck ? 0.35 : 1);
}

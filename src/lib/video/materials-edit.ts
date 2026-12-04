import type { EditScene, PlanIssue } from "./edit-plan.ts";
import { materialCaption, newMaterialsSettings, type VideoAsset, type VideoProject } from "./model.ts";

export function buildMaterialsSequence(project: VideoProject, fps: number, issues: PlanIssue[]) {
  const settings = project.materials ?? newMaterialsSettings();
  const assets = new Map(project.assets.map((asset) => [asset.id, asset]));
  const interior = assets.get(settings.interior ?? "");
  const moodboard = assets.get(settings.moodboard ?? "");
  const samples = settings.samples.map((sample) => ({ ...sample, asset: assets.get(sample.assetId) }));
  const scenes: EditScene[] = [];
  if (!interior || interior.kind === "audio" || interior.kind === "video" && (interior.durationMs ?? 0) * fps < 1000) {
    issues.push({ level: "error", message: "Добавьте фото интерьера или читаемый видеоклип." });
  }
  if (moodboard?.kind !== "image") issues.push({ level: "error", message: "Добавьте фотографию мудборда." });
  if (samples.length < 5 || samples.length > 7 || samples.some(({ asset }) => asset?.kind !== "image")) {
    issues.push({ level: "error", message: "Добавьте от пяти до семи фотографий образцов." });
  }
  if (issues.length || !interior || !moodboard) return { scenes, hookUntil: 0 };

  const frame = (ms: number) => Math.round(ms * fps / 1000);
  const beat = 60_000 / settings.bpm;
  const tick = beat / 48;
  const teaserMinimum = Math.ceil(fps * 0.15) * 1000 / fps;
  const teaserOnBeat = [2, 3, 4, 6, 8].map((parts) => beat / parts)
    .find((interval) => interval >= teaserMinimum && interval <= 200);
  const teaserStep = teaserOnBeat ?? Math.max(Math.ceil(teaserMinimum / tick), Math.round(175 / tick)) * tick;
  const halfBeat = beat / 2;
  const sampleStart = Math.round(7000 / halfBeat) * halfBeat;
  const finaleLength = settings.finale === "none" ? 0 : 1000;
  const minimum = Math.max(700, (11000 - sampleStart - finaleLength) / samples.length);
  const maximum = Math.min(1000, (14000 - sampleStart - finaleLength) / samples.length);
  const target = Math.min(maximum, 5900 / samples.length);
  const firstTick = Math.ceil(minimum / tick);
  const lastTick = Math.floor(maximum / tick);
  const nearestTick = Math.min(lastTick, Math.max(firstTick, Math.round(target / tick)));
  const halfBeatStep = Math.min(Math.floor(lastTick / 24), Math.round(target / halfBeat)) * 24;
  const sampleStep = (halfBeatStep >= firstTick ? halfBeatStep : nearestTick) * tick;

  function add(asset: VideoAsset, id: string, label: string, start: number, end: number, options: Partial<EditScene> = {}) {
    const duration = frame(end) - frame(start);
    scenes.push({
      id, label, from: frame(start), duration, title: "", assetId: asset.id, kind: asset.kind === "video" ? "video" : "image",
      trim: 0, mediaFrames: asset.kind === "video" ? Math.min(duration, Math.floor((asset.durationMs ?? 0) * fps / 1000)) : duration,
      overlap: 0, fit: "cover", focusX: 50, focusY: 50, zoom: false, loop: false, ...options,
    });
  }

  const teaser = [interior, moodboard, ...samples.map(({ asset }) => asset!)];
  teaser.forEach((asset, index) => add(asset, `teaser-${index}`, `Тизер ${index + 1}`,
    index * teaserStep, (index + 1) * teaserStep));
  const teaserEnd = teaser.length * teaserStep;
  add(interior, "interior", "Интерьер", teaserEnd, 4650, { scale: [1, 1.08] });
  add(moodboard, "moodboard", "Мудборд", 4350, sampleStart, { overlap: frame(4650) - frame(4350), scale: [1.06, 1] });
  samples.forEach((sample, index) => {
    const title = materialCaption(sample, sample.asset?.name).trim();
    add(sample.asset!, `sample-${index}`, title || `Образец ${index + 1}`,
      sampleStart + index * sampleStep, sampleStart + (index + 1) * sampleStep, { title });
  });
  const end = sampleStart + samples.length * sampleStep;
  if (settings.finale !== "none") {
    add(settings.finale === "interior" ? interior : moodboard, "finale", "Финал", end, end + finaleLength,
      { title: project.outro.trim() || "Balans" });
  }
  if (interior.kind === "video" && scenes.some((scene) => scene.assetId === interior.id && scene.mediaFrames < scene.duration)) {
    issues.push({ level: "warning", message: "Клип интерьера короткий. Последний кадр продлится до конца сцены." });
  }
  return { scenes, hookUntil: frame(teaserEnd) };
}

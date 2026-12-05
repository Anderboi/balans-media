import { exportPresets, newEditorialSettings, type EditorialMedia, type VideoProject } from "./model.ts";
import type { EditAudio, EditPlan, EditScene, PlanIssue } from "./edit-plan.ts";

export const editorialWipeFrames = 12;
export type FittedText = { lines: string[]; size: number; lineHeight: number };
export const editorialTheme = {
  canvas: "#F3F0E8", text: "#201F1B", muted: "#706A60", lines: "#D6CFC2", accent: "#9B4D35",
  margin: 108, width: 864, top: 268, progressY: 662, mediaY: 720,
  heading: 120, body: 38, mono: 28,
} as const;

export type EditorialPlan = {
  subtitle: string; boardTitle: string; boardCaption: string; cta: string;
  descriptions: Record<string, string>; layout?: Record<string, FittedText>;
};

export function buildEditorialPlan(project: VideoProject): EditPlan {
  const { width, height, fps } = exportPresets.vertical;
  const config = project.editorial ?? newEditorialSettings();
  const frames = (ms: number) => Math.round(ms * fps / 1000);
  const assets = new Map(project.assets.map((asset) => [asset.id, asset]));
  const issues: PlanIssue[] = [];
  const scenes: EditScene[] = [];
  const audio: EditAudio[] = [];
  let cursor = 0;
  const error = (message: string) => issues.push({ level: "error", message });

  function add(id: string, label: string, title: string, durationMs: number, media?: EditorialMedia) {
    const duration = frames(durationMs);
    const asset = media?.assetId ? assets.get(media.assetId) : undefined;
    if (media && (!asset || asset.kind === "audio" || (id === "editorial-board" && asset.kind !== "image"))) {
      error(`${label} — выберите ${id === "editorial-board" ? "изображение" : "фото или видео"}.`);
    }
    const trim = media && asset?.kind === "video" ? frames(media.trimMs) : 0;
    if (media && asset?.kind === "video") {
      const available = Math.floor((asset.durationMs ?? 0) * fps / 1000);
      const out = media.endMs === undefined ? available : frames(media.endMs);
      if (out > available || out <= trim || trim + duration > out) {
        error(`${label} — проверьте начало, конец и длительность видео.`);
      }
    }
    scenes.push({
      id, label, title, from: cursor, duration, trim, mediaFrames: duration, overlap: 0,
      kind: media ? asset?.kind === "video" ? "video" : "image" : "outro", assetId: media?.assetId ?? null,
      fit: media?.fit ?? "contain", focusX: media?.focusX ?? 50, focusY: media?.focusY ?? 50,
      zoom: media?.zoom ?? false, loop: false, volume: media?.volume ?? 0, revealFrames: media ? editorialWipeFrames : undefined,
      scale: media ? [media.scale, media.scale * (media.zoom ? 1.04 : 1)] : undefined,
    });
    cursor += duration;
  }

  if (!project.title.trim()) error("Обложка — введите заголовок.");
  if (!config.items.length) error("Материалы — добавьте хотя бы один материал.");
  if (!config.outro.title.trim()) error("Финал — введите заголовок.");
  add("editorial-intro", "Обложка", project.title, config.intro.durationMs, config.intro);
  add("editorial-board", "Общая композиция", config.board.title, config.board.durationMs, config.board);
  config.items.forEach(({ id, name, media }, index) => {
    const label = `Материал ${index + 1}`;
    if (!name.trim()) error(`${label} — введите название.`);
    add(id, label, name, media.durationMs, media);
  });
  add("editorial-outro", "Финал", config.outro.title, config.outro.durationMs);
  if (cursor > 180 * fps) error("Общая длительность — сократите ролик до трёх минут.");

  if (project.music) {
    const asset = assets.get(project.music.assetId);
    const trim = frames(config.music.startMs);
    const duration = Math.min(cursor, Math.floor((asset?.durationMs ?? 0) * fps / 1000) - trim);
    if (asset?.kind !== "audio" || duration < 1) error("Музыка — проверьте файл и точку начала.");
    else audio.push({
      role: "music", assetId: asset.id, gain: project.music.gain, from: 0, trim, duration,
      fadeIn: Math.min(duration, frames(config.music.fadeInMs)), fade: Math.min(duration, frames(config.music.fadeOutMs)),
    });
  }

  return {
    schemaVersion: 1, template: { id: project.motionTemplateId, version: project.motionTemplateVersion },
    width, height, fps, duration: cursor, brandingProfileId: "balans", title: project.title,
    issues, scenes, audio, captions: [],
    editorial: {
      subtitle: config.subtitle, boardTitle: config.board.title, boardCaption: config.board.caption, cta: config.outro.cta,
      descriptions: Object.fromEntries(config.items.map(({ id, description }) => [id, description])),
    },
  };
}

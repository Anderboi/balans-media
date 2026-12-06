import { exportPresets, legacyEditorialBranding, newEditorialSettings, newEditorialSettingsV2, type EditorialBranding, type EditorialMedia, type VideoProject } from "./model.ts";
import type { EditAudio, EditPlan, EditScene, PlanIssue } from "./edit-plan.ts";

export const editorialWipeFrames = 12;
export type FittedText = { lines: string[]; size: number; lineHeight: number };
export { editorialTheme } from "./motion-design.ts";

export type EditorialOutroCard = {
  id: string; index: number; total: number; itemIds: string[]; startIndex: number;
};
export type EditorialPlan = {
  subtitle: string; boardTitle: string; boardCaption: string; cta: string;
  descriptions: Record<string, string>; layout?: Record<string, FittedText>;
  variant?: "v1" | "v2"; outroCards?: EditorialOutroCard[]; branding?: EditorialBranding;
};

type EditorialVariant = "v1" | "v2";

/** Two cards are only used when one card cannot keep 40 px names inside the safe area. */
export function splitEditorialOutroItems<T extends { name: string }>(items: T[]): T[][] {
  const count = items.length;
  const threshold = count >= 7 ? 24 : 60;
  const needsSplit = count > 10 || (count >= 2 && items.some(({ name }) => name.trim().length > threshold));
  if (!needsSplit) return [items];
  const middle = Math.ceil(count / 2);
  return [items.slice(0, middle), items.slice(middle)];
}

function outroDurationMs(count: number, requested: number, fps: number) {
  const base = count <= 3 ? 3000 : count <= 6 ? 3600 : 4200;
  const animationFrames = 20 + Math.max(0, count - 1) * 4 + 8;
  const readingFrames = Math.round(2 * fps);
  const minimum = Math.ceil((animationFrames + readingFrames) / fps * 1000);
  return Math.max(requested, base, minimum);
}

export function buildEditorialPlan(project: VideoProject): EditPlan {
  return buildEditorialPlanVariant(project, "v1");
}

export function buildEditorialPlanV2(project: VideoProject): EditPlan {
  return buildEditorialPlanVariant(project, "v2");
}

function buildEditorialPlanVariant(project: VideoProject, variant: EditorialVariant): EditPlan {
  const v2 = variant === "v2";
  const { width, height, fps } = exportPresets.vertical;
  const config = project.editorial ?? (v2 ? newEditorialSettingsV2() : newEditorialSettings());
  const frames = (ms: number) => Math.round(ms * fps / 1000);
  const assets = new Map(project.assets.map((asset) => [asset.id, asset]));
  const issues: PlanIssue[] = [];
  const scenes: EditScene[] = [];
  const audio: EditAudio[] = [];
  let cursor = 0;
  const error = (message: string) => issues.push({ level: "error", message });

  function add(id: string, label: string, title: string, durationMs: number, media?: EditorialMedia): EditScene {
    const duration = frames(durationMs);
    const board = id === "editorial-board";
    const asset = media?.assetId ? assets.get(media.assetId) : undefined;
    if (media && (!asset || asset.kind === "audio" || (board && !v2 && asset.kind !== "image"))) {
      error(`${label} — выберите ${board && v2 ? "фото или видео" : board ? "изображение" : "фото или видео"}.`);
    }
    const trim = media && asset?.kind === "video" ? frames(media.trimMs) : 0;
    if (media && asset?.kind === "video") {
      const available = Math.floor((asset.durationMs ?? 0) * fps / 1000);
      const out = media.endMs === undefined ? available : frames(media.endMs);
      if (out > available || out <= trim || trim + duration > out) {
        error(`${label} — проверьте начало, конец и длительность видео.`);
      }
    }
    const automaticZoom = board && v2 && media?.fit === "contain" ? 1 : media?.zoom ? 1.04 : 1;
    const scene: EditScene = {
      id, label, title, from: cursor, duration, trim, mediaFrames: duration, overlap: 0,
      kind: media ? asset?.kind === "video" ? "video" : "image" : "outro", assetId: media?.assetId ?? null,
      fit: media?.fit ?? "contain", focusX: media?.focusX ?? 50, focusY: media?.focusY ?? 50,
      zoom: media?.zoom ?? false, loop: false, volume: board && v2 ? 0 : media?.volume ?? 0,
      revealFrames: board && v2 ? 0 : media ? editorialWipeFrames : undefined,
      scale: media ? [media.scale, media.scale * automaticZoom] : undefined,
    };
    scenes.push(scene);
    cursor += duration;
    return scene;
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

  if (v2) {
    const cards = splitEditorialOutroItems(config.items);
    let startIndex = 0;
    const outroCards: EditorialOutroCard[] = cards.map((items, index) => {
      const id = cards.length === 1 ? "editorial-outro" : `editorial-outro-${index + 1}`;
      const durationMs = outroDurationMs(items.length, config.outro.durationMs, fps);
      add(id, "Финал", config.outro.title, durationMs);
      const card = { id, index, total: cards.length, itemIds: items.map((item) => item.id), startIndex };
      startIndex += items.length;
      return card;
    });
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
        variant: "v2", outroCards, branding: config.outro.branding ?? legacyEditorialBranding, layout: undefined,
      },
    };
  }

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

import { exportPresets, legacyEditorialBranding, newEditorialSettings, newEditorialSettingsV2, type EditorialBranding, type EditorialMedia, type VideoProject } from "./model.ts";
import type { EditAudio, EditPlan, EditScene, PlanIssue } from "./edit-plan.ts";
import { editorialOutroDurationMs, planEditorialRhythm } from "./editorial-rhythm.ts";

export const editorialWipeFrames = 12;
export type FittedText = { lines: string[]; size: number; lineHeight: number; letterSpacing?: number };
export { editorialTheme } from "./motion-design.ts";
export { splitEditorialOutroItems } from "./editorial-rhythm.ts";

export type EditorialOutroCard = {
  id: string; index: number; total: number; itemIds: string[]; startIndex: number;
};
export type EditorialPlan = {
  subtitle: string; boardTitle: string; boardCaption: string; cta: string;
  descriptions: Record<string, string>; layout?: Record<string, FittedText>;
  variant?: "v1" | "v2"; outroCards?: EditorialOutroCard[]; branding?: EditorialBranding;
};

type EditorialVariant = "v1" | "v2";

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

  const rhythmSource = v2 ? planEditorialRhythm(config, fps) : undefined;
  const cards = rhythmSource?.cards ?? [];
  const syncActive = Boolean(v2 && rhythmSource?.plan.enabled && project.music);
  const syncScenes = syncActive ? rhythmSource!.plan.scenes : undefined;
  let syncIndex = 0;
  const nextSyncScene = () => syncScenes?.[syncIndex++];
  if (v2 && rhythmSource?.plan.enabled && !project.music) {
    issues.push({ level: "warning", message: "Синхронизация с музыкой включена, но музыка не выбрана — используются обычные длительности." });
  }
  if (syncActive && rhythmSource) issues.push(...rhythmSource.plan.issues);

  function add(id: string, label: string, title: string, durationMs: number | undefined,
    media?: EditorialMedia, timing?: { fromFrame: number; durationFrames: number }): EditScene {
    const duration = timing?.durationFrames ?? frames(durationMs ?? 0);
    const from = timing?.fromFrame ?? cursor;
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
        error(syncActive
          ? `${label} — клип короче музыкальной сцены. Уменьшите удары, обрежьте клип или замените исходник.`
          : `${label} — проверьте начало, конец и длительность видео.`);
      }
    }
    const automaticZoom = board && v2 && media?.fit === "contain" ? 1 : media?.zoom ? 1.04 : 1;
    const scene: EditScene = {
      id, label, title, from, duration, trim, mediaFrames: duration, overlap: 0,
      kind: media ? asset?.kind === "video" ? "video" : "image" : "outro", assetId: media?.assetId ?? null,
      fit: media?.fit ?? "contain", focusX: media?.focusX ?? 50, focusY: media?.focusY ?? 50,
      zoom: media?.zoom ?? false, loop: false, volume: board && v2 ? 0 : media?.volume ?? 0,
      revealFrames: syncActive || (board && v2) ? 0 : media ? editorialWipeFrames : undefined,
      scale: media ? [media.scale, media.scale * automaticZoom] : undefined,
    };
    scenes.push(scene);
    cursor = from + duration;
    return scene;
  }

  if (!project.title.trim()) error("Обложка — введите заголовок.");
  if (!config.items.length) error("Материалы — добавьте хотя бы один материал.");
  if (!config.outro.title.trim()) error("Финал — введите заголовок.");
  add("editorial-intro", "Обложка", project.title, config.intro.durationMs, config.intro, nextSyncScene());
  add("editorial-board", "Общая композиция", config.board.title, config.board.durationMs, config.board, nextSyncScene());
  config.items.forEach(({ id, name, media }, index) => {
    const label = `Материал ${index + 1}`;
    if (!name.trim()) error(`${label} — введите название.`);
    add(id, label, name, media.durationMs, media, nextSyncScene());
  });

  if (v2) {
    let startIndex = 0;
    const outroCards: EditorialOutroCard[] = cards.map((items, index) => {
      const id = cards.length === 1 ? "editorial-outro" : `editorial-outro-${index + 1}`;
      add(id, "Финал", config.outro.title,
        editorialOutroDurationMs(items.length, config.outro.durationMs, fps), undefined, nextSyncScene());
      const card = { id, index, total: cards.length, itemIds: items.map((item) => item.id), startIndex };
      startIndex += items.length;
      return card;
    });
    if (cursor > 180 * fps) error("Общая длительность — сократите ролик до трёх минут.");

    if (project.music) {
      const asset = assets.get(project.music.assetId);
      const trim = frames(config.music.startMs);
      const available = Math.floor((asset?.durationMs ?? 0) * fps / 1000) - trim;
      const duration = Math.min(cursor, available);
      if (syncActive && config.music.rhythm && asset && asset.durationMs !== null
        && config.music.rhythm.firstBeatMs >= asset.durationMs) {
        error("Первая доля — выходит за пределы музыкального файла.");
      }
      if (asset?.kind !== "audio" || duration < 1) error("Музыка — проверьте файл и точку начала.");
      else {
        if (syncActive && duration < cursor) {
          issues.push({
            level: "warning",
            message: `Музыка закончится раньше ролика на ${((cursor - duration) / fps).toFixed(1)} с. Склейки останутся по сетке, но трек нужно продлить или выбрать другой.`,
          });
        }
        audio.push({
          role: "music", assetId: asset.id, gain: project.music.gain, from: 0, trim, duration,
          fadeIn: Math.min(duration, frames(config.music.fadeInMs)), fade: Math.min(duration, frames(config.music.fadeOutMs)),
        });
      }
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

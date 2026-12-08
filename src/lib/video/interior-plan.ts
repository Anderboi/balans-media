import type { EditAudio, EditPlan, EditScene, PlanIssue } from "./edit-plan.ts";
import type { FittedText } from "./editorial-plan.ts";
import { editorialBrandName, exportPresets, interiorDefaults, newInteriorSettings, type InteriorCoverTheme, type InteriorMedia, type InteriorScene, type InteriorSceneKind, type VideoProject } from "./model.ts";
import { coverMetadataLines, coverMetadataParts, coverMinimalMetadataLines, coverReadingMinimumMs, coverUsesLegacyLayout, type CoverMetadataParts } from "./interior-cover.ts";
import { interiorOutroVisible, planInteriorRhythm } from "./interior-rhythm.ts";

export type InteriorPlanScene = {
  id: string;
  kind: InteriorSceneKind;
  label: string;
  media: InteriorMedia;
  second?: InteriorMedia;
};

export type InteriorPlan = {
  cover: {
    media: InteriorMedia; title: string; metaLines: string[]; meta: CoverMetadataParts;
    theme: InteriorCoverTheme; veilIntensity: number; divider: boolean; legacyLayout: boolean;
    style: "editorial" | "minimal" | "pure"; textAppearance: "instant" | "fade";
  } | null;
  scenes: InteriorPlanScene[];
  outro: { phrase: string; brand: string; media: InteriorMedia } | null;
  layout?: Record<string, FittedText>;
};

export function buildInteriorPlan(project: VideoProject): EditPlan {
  const { width, height, fps } = exportPresets.vertical;
  const config = project.interior ?? newInteriorSettings();
  const frames = (ms: number) => Math.round(ms * fps / 1000);
  const assets = new Map(project.assets.map((asset) => [asset.id, asset]));
  const issues: PlanIssue[] = [];
  const scenes: EditScene[] = [];
  const audio: EditAudio[] = [];
  const error = (message: string) => issues.push({ level: "error", message });
  const warning = (message: string) => issues.push({ level: "warning", message });

  const rhythm = planInteriorRhythm(config, fps);
  const syncActive = rhythm.plan.enabled && Boolean(project.music);
  if (rhythm.plan.enabled && !project.music) {
    warning("Синхронизация с музыкой включена, но музыка не выбрана — используются обычные длительности.");
  }
  if (syncActive) issues.push(...rhythm.plan.issues);
  const timing = new Map(rhythm.slots.map((slot) => [slot.id, slot.rhythm]));
  let cursor = 0;

  function mediaScene(input: {
    key: string; label: string; title: string; media: InteriorMedia; secondary?: InteriorMedia; fallbackAsset?: string;
  }): { scene?: EditScene; media?: InteriorMedia; secondary?: InteriorMedia } {
    const id = input.media.assetId ?? input.fallbackAsset;
    const asset = id ? assets.get(id) : undefined;
    if (!asset || asset.kind === "audio") {
      error(`${input.label} — выберите фото или видео.`);
      return {};
    }
    const slot = timing.get(input.key);
    const duration = syncActive && slot ? slot.durationFrames : frames(input.media.durationMs);
    const trim = asset.kind === "video" ? frames(input.media.trimMs) : 0;
    if (asset.kind === "video") {
      const available = Math.floor((asset.durationMs ?? 0) * fps / 1000);
      const out = input.media.endMs === undefined ? available : frames(input.media.endMs);
      if (out > available || out <= trim || trim + duration > out) {
        error(syncActive
          ? `${input.label} — клип короче музыкальной сцены. Уменьшите число ударов, обрежьте клип или замените исходник.`
          : `${input.label} — проверьте начало, конец и длительность видео.`);
      }
    }
    if (asset.kind === "image" && input.media.scale > 2 && (asset.dimensions?.width ?? 0) < 2600
      && asset.dimensions && asset.dimensions.width < 2600) {
      warning(`${input.label} — исходник ${asset.dimensions.width} px слишком мал для масштаба ${input.media.scale.toFixed(2)}×. Рекомендуется от 2600 px.`);
    }

    let second: InteriorMedia | undefined;
    if (input.secondary) {
      const secondAsset = input.secondary.assetId ? assets.get(input.secondary.assetId) : undefined;
      if (!secondAsset || secondAsset.kind === "audio") {
        error(`${input.label} — выберите второе фото или видео.`);
      } else {
        const secondTrim = secondAsset.kind === "video" ? frames(input.secondary.trimMs) : 0;
        if (secondAsset.kind === "video") {
          const available = Math.floor((secondAsset.durationMs ?? 0) * fps / 1000);
          const out = input.secondary.endMs === undefined ? available : frames(input.secondary.endMs);
          if (out > available || out <= secondTrim || secondTrim + duration > out) {
            error(`${input.label} — второе видео короче сцены. Обрежьте клип или уменьшите длительность.`);
          }
        }
        second = input.secondary;
      }
    }

    const scene: EditScene = {
      id: input.key, label: input.label, title: input.title, from: cursor, duration, trim,
      mediaFrames: duration, overlap: 0, kind: asset.kind,
      assetId: asset.id, fit: input.media.fit, focusX: input.media.focusX, focusY: input.media.focusY,
      zoom: input.media.motion === "zoom-in", loop: false, volume: input.media.volume,
      scale: [input.media.scale, input.media.scale], revealFrames: 0,
      ...(second && second.assetId ? { secondary: {
        assetId: second.assetId, kind: assets.get(second.assetId)?.kind === "video" ? "video" : "image",
        fit: second.fit, focusX: second.focusX, focusY: second.focusY, scale: second.scale,
        trim: assets.get(second.assetId)?.kind === "video" ? frames(second.trimMs) : 0, volume: second.volume,
      } } : {}),
    };
    scenes.push(scene);
    cursor = scene.from + duration;
    return { scene, media: input.media, secondary: second };
  }

  let coverPlan: InteriorPlan["cover"] = null;
  if (config.cover.enabled) {
    const result = mediaScene({
      key: "interior-cover", label: "Обложка", title: config.cover.title, media: config.cover.media,
    });
    if (result.media) {
      const style = config.cover.style;
      const metaLines = style === "minimal" ? coverMinimalMetadataLines(config.cover) : coverMetadataLines(config.cover);
      coverPlan = {
        media: result.media, title: config.cover.title, metaLines, meta: coverMetadataParts(config.cover),
        theme: config.cover.theme, veilIntensity: config.cover.veilIntensity, divider: config.cover.divider,
        legacyLayout: style === "editorial" && coverUsesLegacyLayout(config.cover),
        style, textAppearance: config.cover.textAppearance,
      };
      const readingMs = style === "pure" ? 0 : coverReadingMinimumMs(config.cover);
      if (readingMs && result.scene && result.scene.duration / fps * 1000 < readingMs) {
        warning(`Обложка — для выбранного текста рекомендуется не меньше ${(readingMs / 1000).toFixed(1).replace(".", ",")} с чтения.`);
      }
    }
  }

  const bodyPlan: InteriorPlanScene[] = [];
  config.scenes.forEach((scene: InteriorScene, index) => {
    const label = `${scene.kind === "space" ? "Общий вид" : scene.kind === "detail" ? "Деталь"
      : scene.kind === "perspective" ? "Перспектива" : "Атмосфера"} ${index + 1}`;
    const result = mediaScene({
      key: scene.id, label, title: scene.caption, media: scene.media,
      secondary: scene.kind === "perspective" ? scene.second : undefined,
    });
    if (result.media) bodyPlan.push({ id: scene.id, kind: scene.kind, label, media: result.media, second: result.secondary });
  });

  const firstBodyAsset = bodyPlan.find(({ media }) => media.assetId)?.media.assetId;
  let outroPlan: InteriorPlan["outro"] = null;
  if (interiorOutroVisible(config)) {
    const brand = editorialBrandName(config.outro.branding);
    const configured = config.outro.media;
    const fallback = config.cover.media.assetId ? config.cover.media : bodyPlan[0]?.media ?? config.cover.media;
    const media = {
      ...(configured?.assetId ? configured : fallback),
      assetId: configured?.assetId ?? config.cover.media.assetId ?? firstBodyAsset,
      durationMs: configured?.durationMs ?? interiorDefaults.outro,
    };
    const result = mediaScene({ key: "interior-outro", label: "Финал", title: config.outro.phrase, media });
    if (result.media) outroPlan = { phrase: config.outro.phrase, brand, media: result.media };
  }

  if (!coverPlan && !bodyPlan.length && !outroPlan) {
    error("Добавьте хотя бы один кадр: обложку, сцену или финал.");
  }
  if (cursor > 180 * fps) error("Общая длительность — сократите ролик до трёх минут.");

  if (project.music) {
    const asset = assets.get(project.music.assetId);
    const trim = frames(config.music.startMs);
    const available = Math.floor((asset?.durationMs ?? 0) * fps / 1000) - trim;
    const duration = Math.min(cursor, available);
    if (asset?.kind !== "audio" || duration < 1) error("Музыка — проверьте файл и точку начала.");
    else {
      if (syncActive && rhythm.plan.enabled && config.music.rhythm
        && asset.durationMs !== null && config.music.rhythm.firstBeatMs >= asset.durationMs) {
        error("Первая доля — выходит за пределы музыкального файла.");
      }
      if (syncActive && duration < cursor) {
        warning(`Музыка закончится раньше ролика на ${((cursor - duration) / fps).toFixed(1)} с. Склейки останутся по сетке.`);
      }
      audio.push({
        role: "music", assetId: asset.id, gain: project.music.gain, from: 0, trim, duration,
        fadeIn: Math.min(duration, frames(config.music.fadeInMs)),
        fade: Math.min(duration, frames(config.music.fadeOutMs)),
      });
    }
  }

  return {
    schemaVersion: 1, template: { id: project.motionTemplateId, version: project.motionTemplateVersion },
    width, height, fps, duration: Math.max(1, cursor), brandingProfileId: "balans", title: project.title,
    issues, scenes, audio, captions: [],
    interior: { cover: coverPlan, scenes: bodyPlan, outro: outroPlan },
  };
}


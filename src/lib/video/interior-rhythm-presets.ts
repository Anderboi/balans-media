import { coverReadingMinimumMs } from "./interior-cover.ts";
import { interiorOutroVisible, planInteriorRhythm } from "./interior-rhythm.ts";
import {
  defaultInteriorRhythm, type InteriorRhythm, type InteriorSceneKind, type InteriorSettings,
} from "./model.ts";

export const interiorRhythmPresetIds = ["portfolio", "editorial", "social"] as const;
export type InteriorRhythmPresetId = (typeof interiorRhythmPresetIds)[number];

type SceneTiming = Record<InteriorSceneKind | "cover" | "outro", number>;

export type InteriorRhythmPreset = {
  id: InteriorRhythmPresetId;
  label: string;
  description: string;
  durations: SceneTiming;
  beats: InteriorRhythm["beats"];
};

export const interiorRhythmPresets: Record<InteriorRhythmPresetId, InteriorRhythmPreset> = {
  portfolio: {
    id: "portfolio", label: "Portfolio",
    description: "Спокойный созерцательный монтаж: больше времени на архитектуру и материалы.",
    durations: { cover: 3000, space: 4000, detail: 3000, perspective: 4000, atmosphere: 4000, outro: 3000 },
    beats: { cover: 6, space: 8, detail: 6, perspective: 8, atmosphere: 8, outro: 6 },
  },
  editorial: {
    id: "editorial", label: "Editorial",
    description: "Сбалансированный редакционный ритм: текущая пауза между кадрами.",
    durations: { cover: 2000, space: 2500, detail: 2000, perspective: 2500, atmosphere: 2500, outro: 2500 },
    beats: { cover: 4, space: 4, detail: 4, perspective: 4, atmosphere: 4, outro: 4 },
  },
  social: {
    id: "social", label: "Social",
    description: "Короткий динамичный ролик для быстрого просмотра.",
    durations: { cover: 1500, space: 2000, detail: 1600, perspective: 1800, atmosphere: 2000, outro: 2000 },
    beats: { cover: 2, space: 4, detail: 3, perspective: 3, atmosphere: 4, outro: 4 },
  },
};

/**
 * One-time application: changes scene durations and beat counts only. Motion,
 * sources, order, focus, scale, cover styling and branding are preserved.
 */
export function applyInteriorRhythmPreset(settings: InteriorSettings, id: InteriorRhythmPresetId): InteriorSettings {
  const preset = interiorRhythmPresets[id];
  const rhythm = settings.music.rhythm ?? defaultInteriorRhythm;
  const coverDuration = Math.max(preset.durations.cover, coverReadingMinimumMs(settings.cover));
  return {
    ...settings,
    cover: { ...settings.cover, media: { ...settings.cover.media, durationMs: coverDuration } },
    scenes: settings.scenes.map((scene) => ({
      ...scene,
      media: { ...scene.media, durationMs: preset.durations[scene.kind] },
    })),
    outro: settings.outro.media
      ? { ...settings.outro, media: { ...settings.outro.media, durationMs: preset.durations.outro } }
      : { ...settings.outro },
    music: {
      ...settings.music,
      rhythm: { ...rhythm, beats: { ...preset.beats } },
    },
  };
}

/** Expected duration shown before applying; BPM uses the existing planner. */
export function interiorPresetDurationMs(settings: InteriorSettings, id: InteriorRhythmPresetId) {
  const applied = applyInteriorRhythmPreset(settings, id);
  if (applied.music.rhythm?.enabled) return planInteriorRhythm(applied, 30).plan.totalMs;
  let total = applied.cover.enabled ? applied.cover.media.durationMs : 0;
  total += applied.scenes.reduce((sum, scene) => sum + scene.media.durationMs, 0);
  if (interiorOutroVisible(applied)) total += applied.outro.media?.durationMs ?? 0;
  return total;
}

export function formatPresetDuration(ms: number) {
  return `${(ms / 1000).toFixed(1).replace(".", ",")} с`;
}

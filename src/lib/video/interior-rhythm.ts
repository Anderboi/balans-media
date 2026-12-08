import {
  buildEditorialRhythm, type EditorialRhythmPlan, type EditorialRhythmScene,
  type EditorialRhythmSceneSpec,
} from "./editorial-rhythm.ts";
import { coverReadingMinimumMs } from "./interior-cover.ts";
import {
  defaultInteriorRhythm, editorialBrandName, interiorSceneLabels,
  type InteriorRhythm, type InteriorSceneKind, type InteriorSettings,
} from "./model.ts";

/** Readability floors for Interior Showcase scenes. */
export const interiorSceneMinimums = {
  cover: 2000, space: 1200, detail: 1600, perspective: 1600, atmosphere: 2000, outro: 1800,
} as const;

/** Pure and short Minimal covers may start at 1.5 s; Editorial keeps 2 s. */
export function interiorCoverMinimumMs(settings: InteriorSettings) {
  if (settings.cover.style === "pure") return 1500;
  if (settings.cover.style === "minimal") return coverReadingMinimumMs(settings.cover);
  return Math.max(interiorSceneMinimums.cover, coverReadingMinimumMs(settings.cover));
}

export type InteriorRhythmSlot = {
  id: string;
  kind: InteriorSceneKind | "cover" | "outro";
  label: string;
  rhythm: EditorialRhythmScene;
};

export type InteriorRhythmResult = {
  plan: EditorialRhythmPlan;
  slots: InteriorRhythmSlot[];
};

/**
 * Interior scenes use the same absolute beat grid as Editorial V2. Cover maps to
 * the intro paragraph, body scenes to detail paragraphs and the outro to its own
 * paragraph, so the shared builder keeps one rounding point for all boundaries.
 */
export function planInteriorRhythm(settings: InteriorSettings, fps: number): InteriorRhythmResult {
  const rhythm = settings.music.rhythm ?? defaultInteriorRhythm;
  const entries: { id: string; kind: InteriorRhythmSlot["kind"]; label: string; spec: EditorialRhythmSceneSpec }[] = [];

  if (settings.cover.enabled) {
    entries.push({
      id: "interior-cover", kind: "cover", label: "Обложка",
      spec: { type: "intro", label: "Обложка", requestedBeats: rhythm.beats.cover, minimumMs: interiorCoverMinimumMs(settings) },
    });
  }
  for (const scene of settings.scenes) {
    entries.push({
      id: scene.id, kind: scene.kind, label: interiorSceneLabels[scene.kind],
      spec: { type: "detail", label: interiorSceneLabels[scene.kind],
        requestedBeats: rhythm.beats[scene.kind], minimumMs: interiorSceneMinimums[scene.kind] },
    });
  }
  if (interiorOutroVisible(settings)) {
    entries.push({
      id: "interior-outro", kind: "outro", label: "Финал",
      spec: { type: "outro", label: "Финал", requestedBeats: rhythm.beats.outro, minimumMs: interiorSceneMinimums.outro },
    });
  }

  const plan = buildEditorialRhythm({
    enabled: rhythm.enabled, bpm: rhythm.bpm, firstBeatMs: rhythm.firstBeatMs,
    musicStartMs: settings.music.startMs, syncOffsetMs: rhythm.syncOffsetMs,
    scenes: entries.map(({ spec }) => spec), fps,
  });
  return {
    plan,
    slots: entries.map(({ id, kind, label }, index) => ({ id, kind, label, rhythm: plan.scenes[index] })),
  };
}

export function interiorOutroVisible(settings: InteriorSettings) {
  return settings.outro.enabled
    && Boolean(settings.outro.phrase.trim() || editorialBrandName(settings.outro.branding));
}

export function interiorRhythm(settings: InteriorSettings): InteriorRhythm {
  return settings.music.rhythm ?? defaultInteriorRhythm;
}

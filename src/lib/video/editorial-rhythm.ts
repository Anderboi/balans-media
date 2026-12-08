import type { PlanIssue } from "./edit-plan.ts";
import {
  defaultEditorialRhythm, editorialBeatCounts,
  type EditorialBeatCount, type EditorialRhythm, type EditorialSettings,
} from "./model.ts";

/** Readability floors for beat-synced scenes. The schema floor remains minEditorialSceneMs. */
export const editorialSceneMinimums = { intro: 2000, board: 1200, detail: 2000 } as const;

export type EditorialRhythmSceneType = "intro" | "board" | "detail" | "outro";

export type EditorialRhythmSceneSpec = {
  type: EditorialRhythmSceneType;
  label: string;
  requestedBeats: EditorialBeatCount;
  minimumMs: number;
};

export type EditorialRhythmScene = EditorialRhythmSceneSpec & {
  actualBeats: EditorialBeatCount;
  startMs: number;
  endMs: number;
  fromFrame: number;
  durationFrames: number;
  corrected: boolean;
};

export type EditorialRhythmPlan = {
  enabled: boolean;
  bpm: number;
  firstBeatMs: number;
  musicStartMs: number;
  syncOffsetMs: number;
  beatDurationMs: number;
  leadInMs: number;
  scenes: EditorialRhythmScene[];
  totalMs: number;
  totalFrames: number;
  totalBeats: number;
  issues: PlanIssue[];
};

export type EditorialRhythmPlanResult = {
  cards: EditorialSettings["items"][];
  rhythm: EditorialRhythm;
  plan: EditorialRhythmPlan;
};

/** Two cards are only used when one card cannot keep 40 px names inside the safe area. */
export function splitEditorialOutroItems<T extends { name: string }>(items: T[]): T[][] {
  const count = items.length;
  const threshold = count >= 7 ? 24 : 60;
  const needsSplit = count > 10 || (count >= 2 && items.some(({ name }) => name.trim().length > threshold));
  if (!needsSplit) return [items];
  const middle = Math.ceil(count / 2);
  return [items.slice(0, middle), items.slice(middle)];
}

export function editorialOutroDurationMs(count: number, requested: number, fps: number) {
  const base = count <= 3 ? 3000 : count <= 6 ? 3600 : 4200;
  const animationFrames = 20 + Math.max(0, count - 1) * 4 + 8;
  const readingFrames = Math.round(2 * fps);
  const minimum = Math.ceil((animationFrames + readingFrames) / fps * 1000);
  return Math.max(requested, base, minimum);
}

export function beatDurationMs(bpm: number) {
  return 60_000 / bpm;
}

function nextBeatCount(current: EditorialBeatCount): EditorialBeatCount {
  const index = editorialBeatCounts.indexOf(current);
  return editorialBeatCounts[Math.min(editorialBeatCounts.length - 1, Math.max(0, index + 1))];
}

export function buildEditorialRhythm(input: {
  enabled: boolean; bpm: number; firstBeatMs: number; musicStartMs: number; syncOffsetMs?: number;
  scenes: EditorialRhythmSceneSpec[]; fps: number;
}): EditorialRhythmPlan {
  const beatMs = beatDurationMs(input.bpm);
  const syncOffsetMs = input.syncOffsetMs ?? 0;
  const offsetMs = input.firstBeatMs - input.musicStartMs;
  const leadInMs = offsetMs >= 0 ? offsetMs : ((offsetMs % beatMs) + beatMs) % beatMs;
  const issues: PlanIssue[] = [];
  const scenes: EditorialRhythmScene[] = [];
  let previousEndMs = 0;
  let previousFrame = 0;
  let totalBeats = 0;
  let rawBoundaryMs = 0;

  input.scenes.forEach((spec, index) => {
    const startMs = index === 0 ? 0 : previousEndMs;
    const durationFor = (beats: EditorialBeatCount) => index === 0
      ? leadInMs + beats * beatMs + syncOffsetMs
      : beats * beatMs;
    let actualBeats = spec.requestedBeats;
    while (durationFor(actualBeats) < spec.minimumMs && actualBeats < 16) {
      actualBeats = nextBeatCount(actualBeats);
    }
    // Offset is applied to every absolute boundary. Between scenes 1+ it cancels
    // out in the duration; only the first scene and the total shift.
    rawBoundaryMs += (index === 0 ? leadInMs : 0) + actualBeats * beatMs;
    const endMs = rawBoundaryMs + syncOffsetMs;
    const durationMs = endMs - startMs;
    const endFrame = Math.round(endMs * input.fps / 1000);
    const fromFrame = index === 0 ? 0 : previousFrame;
    const corrected = actualBeats !== spec.requestedBeats;
    if (corrected) {
      issues.push({
        level: "warning",
        message: `${spec.label}: ${spec.requestedBeats} → ${actualBeats} ударов, `
          + `чтобы сцена длилась не меньше ${(spec.minimumMs / 1000).toFixed(2)} с.`,
      });
    } else if (durationMs < spec.minimumMs) {
      issues.push({
        level: "warning",
        message: `${spec.label}: 16 ударов всё ещё короче минимума ${(spec.minimumMs / 1000).toFixed(2)} с.`,
      });
    }
    scenes.push({
      ...spec, actualBeats, startMs, endMs, fromFrame,
      durationFrames: endFrame - fromFrame, corrected,
    });
    previousEndMs = endMs;
    previousFrame = endFrame;
    totalBeats += actualBeats;
  });

  return {
    enabled: input.enabled, bpm: input.bpm, firstBeatMs: input.firstBeatMs,
    musicStartMs: input.musicStartMs, syncOffsetMs, beatDurationMs: beatMs, leadInMs,
    scenes, totalMs: previousEndMs, totalFrames: previousFrame, totalBeats, issues,
  };
}

/** Builds the scene order and the beat grid used by both the plan and the editor summary. */
export function planEditorialRhythm(settings: EditorialSettings, fps: number): EditorialRhythmPlanResult {
  const rhythm = settings.music.rhythm ?? defaultEditorialRhythm;
  const cards = splitEditorialOutroItems(settings.items);
  const scenes: EditorialRhythmSceneSpec[] = [
    { type: "intro", label: "Обложка", requestedBeats: rhythm.beats.intro, minimumMs: editorialSceneMinimums.intro },
    { type: "board", label: "Общая композиция", requestedBeats: rhythm.beats.board, minimumMs: editorialSceneMinimums.board },
    ...settings.items.map((item, index) => ({
      type: "detail" as const, label: `Материал ${index + 1}`,
      requestedBeats: rhythm.beats.detail, minimumMs: editorialSceneMinimums.detail,
    })),
    ...cards.map((items, index) => ({
      type: "outro" as const, label: cards.length === 1 ? "Финал" : `Финал ${index + 1}`,
      requestedBeats: rhythm.beats.outro,
      minimumMs: editorialOutroDurationMs(items.length, settings.outro.durationMs, fps),
    })),
  ];
  return {
    cards, rhythm,
    plan: buildEditorialRhythm({
      enabled: rhythm.enabled, bpm: rhythm.bpm, firstBeatMs: rhythm.firstBeatMs,
      musicStartMs: settings.music.startMs, syncOffsetMs: rhythm.syncOffsetMs,
      scenes, fps,
    }),
  };
}

import assert from "node:assert/strict";
import test from "node:test";
import { buildEditorialPlanV2 } from "../src/lib/video/editorial-plan.ts";
import { beatDurationMs, planEditorialRhythm } from "../src/lib/video/editorial-rhythm.ts";
import {
  defaultEditorialRhythm, editorialV2Template, newEditorialMedia, newEditorialSettings, newEditorialSettingsV2,
  newProject, videoProjectSchema, type EditorialRhythm, type VideoProject,
} from "../src/lib/video/model.ts";

const imageId = "00000000-0000-4000-8000-000000000001";
const videoId = "00000000-0000-4000-8000-000000000002";
const musicId = "00000000-0000-4000-8000-000000000003";
const itemId = (index: number) => `00000000-0000-4000-8000-${String(index + 10).padStart(12, "0")}`;
const shortNames = ["Лён", "Дуб", "Шерсть", "Камень", "Керамика", "Латунь"];
const longNames = Array.from({ length: 10 }, (_, index) => `Материал с длинным названием ${index + 1}`);

function rhythm(overrides: Partial<EditorialRhythm> = {}): EditorialRhythm {
  return {
    ...defaultEditorialRhythm,
    beats: { ...defaultEditorialRhythm.beats },
    enabled: true,
    ...overrides,
  };
}

function projectFor(names: string[], options: {
  rhythm?: EditorialRhythm; musicDurationMs?: number; musicStartMs?: number;
  videoDetailMs?: number; music?: boolean;
} = {}): VideoProject {
  const settings = newEditorialSettingsV2();
  const assets = [
    { id: imageId, name: "room.jpg", kind: "image" as const, durationMs: null },
    ...(options.videoDetailMs ? [{ id: videoId, name: "clip.mp4", kind: "video" as const, durationMs: options.videoDetailMs }] : []),
    { id: musicId, name: "music.mp3", kind: "audio" as const, durationMs: options.musicDurationMs ?? 30_000 },
  ];
  return videoProjectSchema.parse({
    ...newProject("Обложка"),
    motionTemplateId: editorialV2Template,
    videoTemplateId: editorialV2Template,
    assets,
    music: options.music === false ? null : { assetId: musicId, gain: 0.5 },
    editorial: {
      ...settings,
      intro: { ...settings.intro, assetId: imageId },
      board: { ...settings.board, assetId: imageId },
      items: names.map((name, index) => ({
        id: itemId(index), name, description: "",
        media: { ...newEditorialMedia(2000), assetId: options.videoDetailMs ? videoId : imageId },
      })),
      outro: { ...settings.outro, branding: { enabled: false, name: "", align: "left", divider: false } },
      music: { ...settings.music, startMs: options.musicStartMs ?? 0, rhythm: options.rhythm ?? settings.music.rhythm },
    },
  });
}

function planFor(project: VideoProject) {
  return buildEditorialPlanV2(project);
}

function rhythmFor(project: VideoProject) {
  return planEditorialRhythm(project.editorial!, 30);
}

test("new V2 projects default to 120 BPM, four/four/four/eight beats and sync off", () => {
  const settings = newEditorialSettingsV2();
  assert.deepEqual(settings.music.rhythm, {
    enabled: false, bpm: 120, firstBeatMs: 0, syncOffsetMs: 0,
    beats: { intro: 4, board: 4, detail: 4, outro: 8 },
  });
  assert.equal("rhythm" in newEditorialSettings().music, false);
});

test("beat duration matches the BPM values from the task", () => {
  assert.equal(beatDurationMs(60), 1000);
  assert.equal(beatDurationMs(90), 60000 / 90);
  assert.equal(beatDurationMs(120), 500);
  assert.equal(beatDurationMs(128), 468.75);
  assert.equal(beatDurationMs(140), 60000 / 140);
  assert.equal(beatDurationMs(180), 60000 / 180);
});

test("120 BPM with four materials produces 60-frame scenes and a 480-frame plan", () => {
  const plan = planFor(projectFor(shortNames.slice(0, 4), { rhythm: rhythm() }));
  assert.deepEqual(plan.scenes.map(({ id, from, duration }) => [id, from, duration]), [
    ["editorial-intro", 0, 60],
    ["editorial-board", 60, 60],
    [itemId(0), 120, 60],
    [itemId(1), 180, 60],
    [itemId(2), 240, 60],
    [itemId(3), 300, 60],
    ["editorial-outro", 360, 120],
  ]);
  assert.equal(plan.duration, 480);
  assert.deepEqual(plan.issues, []);
});

test("60 and 90 BPM keep every boundary on the beat grid", () => {
  for (const bpm of [60, 90]) {
    const plan = planFor(projectFor(shortNames.slice(0, 4), { rhythm: rhythm({ bpm }) }));
    const beatMs = beatDurationMs(bpm);
    const rhythmPlan = rhythmFor(projectFor(shortNames.slice(0, 4), { rhythm: rhythm({ bpm }) })).plan;
    assert.equal(rhythmPlan.leadInMs, 0);
    let beatIndex = 0;
    for (const scene of rhythmPlan.scenes) {
      beatIndex += scene.actualBeats;
      const expectedEnd = beatIndex * beatMs;
      assert.ok(Math.abs(scene.endMs - expectedEnd) < 1e-9, `${bpm} BPM end`);
      assert.equal(scene.fromFrame + scene.durationFrames, Math.round(scene.endMs * 30 / 1000));
    }
    assert.equal(plan.duration, Math.round(rhythmPlan.totalMs * 30 / 1000));
  }
});

test("128 and 140 BPM increase short scenes to the next allowed beat count", () => {
  const cases = [
    { bpm: 128, expected: [6, 4, 6, 6, 6, 6, 8] },
    { bpm: 140, expected: [6, 4, 6, 6, 6, 6, 12] },
  ];
  for (const { bpm, expected } of cases) {
    const result = rhythmFor(projectFor(shortNames.slice(0, 4), { rhythm: rhythm({ bpm }) }));
    assert.deepEqual(result.plan.scenes.map(({ actualBeats }) => actualBeats), expected);
    assert.ok(result.plan.issues.some(({ message }) => message.includes("6 ударов")));
    assert.ok(result.plan.scenes.every(({ durationFrames, endMs, fromFrame }) =>
      fromFrame + durationFrames === Math.round(endMs * 30 / 1000)));
  }
});

test("180 BPM increases intro, detail and outro to readable durations", () => {
  const result = rhythmFor(projectFor(shortNames.slice(0, 4), { rhythm: rhythm({ bpm: 180 }) }));
  assert.deepEqual(result.plan.scenes.map(({ actualBeats }) => actualBeats), [6, 4, 6, 6, 6, 6, 12]);
  const outro = result.plan.scenes.at(-1)!;
  assert.equal(outro.actualBeats, 12);
  assert.ok(outro.endMs - outro.startMs >= 3600);
  assert.ok(result.plan.issues.some(({ message }) => message.includes("Финал: 8 → 12")));
});

test("non-zero first beat adds lead-in and keeps the following cuts on the grid", () => {
  const project = projectFor(shortNames.slice(0, 4), { rhythm: rhythm({ firstBeatMs: 500 }), musicStartMs: 0 });
  const result = rhythmFor(project);
  assert.equal(result.plan.leadInMs, 500);
  assert.equal(result.plan.scenes[0].startMs, 0);
  assert.equal(result.plan.scenes[0].endMs, 2500);
  assert.equal(result.plan.scenes[0].fromFrame, 0);
  assert.equal(result.plan.scenes[0].durationFrames, 75);
  assert.equal(result.plan.scenes[1].fromFrame, 75);
  assert.equal(result.plan.totalMs, 16500);
  assert.equal(result.plan.totalFrames, 495);

  const trimmed = projectFor(shortNames.slice(0, 4), { rhythm: rhythm({ firstBeatMs: 1500 }), musicStartMs: 1000 });
  assert.equal(rhythmFor(trimmed).plan.leadInMs, 500);
  const beforeTrim = projectFor(shortNames.slice(0, 4), { rhythm: rhythm({ firstBeatMs: 500 }), musicStartMs: 1000 });
  assert.equal(rhythmFor(beforeTrim).plan.leadInMs, 0);
});

test("scene durations accumulate absolute frame boundaries without drift", () => {
  for (const bpm of [128, 140, 180]) {
    const result = rhythmFor(projectFor(shortNames.slice(0, 4), { rhythm: rhythm({ bpm }) }));
    const frames = result.plan.scenes.reduce((total, scene) => total + scene.durationFrames, 0);
    assert.equal(frames, result.plan.totalFrames);
    assert.equal(result.plan.scenes.at(-1)!.fromFrame + result.plan.scenes.at(-1)!.durationFrames, result.plan.totalFrames);
    for (const scene of result.plan.scenes) {
      const exact = scene.endMs * 30 / 1000;
      assert.ok(Math.abs(scene.fromFrame + scene.durationFrames - exact) <= 0.5 + 1e-9);
    }
  }
});

test("2, 4, 6 and 10 materials keep the expected card count and scene count", () => {
  const cases = [
    { names: shortNames.slice(0, 2), cards: 1, scenes: 5 },
    { names: shortNames.slice(0, 4), cards: 1, scenes: 7 },
    { names: shortNames.slice(0, 6), cards: 1, scenes: 9 },
    { names: longNames, cards: 2, scenes: 14 },
  ];
  for (const { names, cards, scenes } of cases) {
    const result = rhythmFor(projectFor(names, { rhythm: rhythm() }));
    assert.equal(result.cards.length, cards);
    assert.equal(result.plan.scenes.length, scenes);
    assert.equal(new Set(result.plan.scenes.map(({ label }) => label)).size, result.plan.scenes.length);
  }
});

test("two-card outro applies the reading minimum to each card", () => {
  const result = rhythmFor(projectFor(longNames, { rhythm: rhythm({ bpm: 180 }) }));
  const outro = result.plan.scenes.filter(({ type }) => type === "outro");
  assert.equal(outro.length, 2);
  assert.ok(outro.every(({ actualBeats, endMs, startMs }) => actualBeats === 12 && endMs - startMs >= 3600));
});

test("short video sources produce a clear sync warning instead of speeding the clip", () => {
  const plan = planFor(projectFor(shortNames.slice(0, 4), { rhythm: rhythm(), videoDetailMs: 1500 }));
  assert.ok(plan.issues.some(({ level, message }) => level === "error" && message.includes("клип короче музыкальной сцены")));
});

test("music shorter than the synced plan adds a warning and clips the audio", () => {
  const plan = planFor(projectFor(shortNames.slice(0, 4), { rhythm: rhythm(), musicDurationMs: 5000 }));
  assert.ok(plan.issues.some(({ level, message }) => level === "warning" && message.includes("Музыка закончится раньше ролика")));
  assert.equal(plan.audio[0].duration, 150);
  assert.equal(plan.duration, 480);
});

test("first beat outside the music file is rejected", () => {
  const plan = planFor(projectFor(shortNames.slice(0, 4), {
    rhythm: rhythm({ firstBeatMs: 6000 }), musicDurationMs: 5000,
  }));
  assert.ok(plan.issues.some(({ level, message }) => level === "error" && message.includes("Первая доля")));
});

test("RHYTHM DISABLED keeps the previous editorial durations", () => {
  const project = projectFor(shortNames.slice(0, 4), { rhythm: rhythm({ enabled: false }) });
  const plan = planFor(project);
  assert.deepEqual(plan.scenes.map(({ from, duration }) => [from, duration]), [
    [0, 72], [72, 60], [132, 60], [192, 60], [252, 60], [312, 60], [372, 108],
  ]);
  assert.equal(plan.duration, 480);
  assert.equal(plan.issues.some(({ message }) => message.includes("Синхронизация")), false);
});

test("old projects without rhythm settings keep their previous durations", () => {
  const project = projectFor(shortNames.slice(0, 4), { rhythm: rhythm({ enabled: false }) });
  const legacy = JSON.parse(JSON.stringify(project));
  delete legacy.editorial.music.rhythm;
  const restored = videoProjectSchema.parse(legacy);
  const plan = planFor(restored);
  assert.equal(plan.scenes[0].duration, 72);
  assert.equal(plan.scenes.at(-1)?.duration, 108);
});

test("sync on without music falls back to non-sync durations with a warning", () => {
  const plan = planFor(projectFor(shortNames.slice(0, 4), { rhythm: rhythm(), music: false }));
  assert.equal(plan.scenes[0].duration, 72);
  assert.ok(plan.issues.some(({ level, message }) => level === "warning" && message.includes("музыка не выбрана")));
});

test("changing BPM after assets are loaded rebuilds different but grid-aligned timings", () => {
  const project = projectFor(shortNames.slice(0, 4), { rhythm: rhythm({ bpm: 120 }) });
  const slow = planFor(project);
  const fastProject = { ...project, editorial: { ...project.editorial!, music: { ...project.editorial!.music, rhythm: rhythm({ bpm: 140 }) } } };
  const fast = planFor(fastProject);
  assert.notEqual(slow.duration, fast.duration);
  assert.equal(fast.duration, Math.round(rhythmFor(fastProject).plan.totalMs * 30 / 1000));
  assert.equal(slow.scenes.map(({ id }) => id).join(","), fast.scenes.map(({ id }) => id).join(","));
});

test("rhythm settings survive a project JSON roundtrip", () => {
  const project = projectFor(shortNames.slice(0, 4), { rhythm: rhythm({ enabled: true, bpm: 128, firstBeatMs: 500 }) });
  const restored = videoProjectSchema.parse(JSON.parse(JSON.stringify(project)));
  assert.deepEqual(restored.editorial?.music.rhythm, project.editorial?.music.rhythm);
  assert.equal(planFor(restored).duration, planFor(project).duration);
});

test("rhythm schema rejects out-of-range BPM, beats and negative first beat", () => {
  const base = projectFor(shortNames.slice(0, 2), { rhythm: rhythm() });
  const invalidBpm = { ...base, editorial: { ...base.editorial, music: { ...base.editorial?.music, rhythm: rhythm({ bpm: 181 }) } } };
  const invalidBeats = { ...base, editorial: { ...base.editorial, music: { ...base.editorial?.music, rhythm: { ...rhythm(), beats: { ...rhythm().beats, intro: 5 } } } } };
  const invalidFirstBeat = { ...base, editorial: { ...base.editorial, music: { ...base.editorial?.music, rhythm: rhythm({ firstBeatMs: -1 }) } } };
  assert.equal(videoProjectSchema.safeParse(invalidBpm).success, false);
  assert.equal(videoProjectSchema.safeParse(invalidBeats).success, false);
  assert.equal(videoProjectSchema.safeParse(invalidFirstBeat).success, false);
  const partial = { ...base, editorial: { ...base.editorial, music: { ...base.editorial?.music, rhythm: { enabled: true, bpm: 90 } } } };
  const parsed = videoProjectSchema.parse(partial);
  assert.equal(parsed.editorial?.music.rhythm?.firstBeatMs, 0);
  assert.equal(parsed.editorial?.music.rhythm?.syncOffsetMs, 0);
  assert.deepEqual(parsed.editorial?.music.rhythm?.beats, { intro: 4, board: 4, detail: 4, outro: 8 });
});

test("synced Editorial V2 cuts directly on the beat while sync off keeps the wipe", () => {
  const synced = planFor(projectFor(shortNames.slice(0, 4), { rhythm: rhythm() }));
  assert.equal(synced.scenes.find(({ id }) => id === "editorial-intro")?.revealFrames, 0);
  assert.equal(synced.scenes[2].revealFrames, 0);
  assert.equal(synced.scenes.at(-1)?.revealFrames, 0);
  const legacy = planFor(projectFor(shortNames.slice(0, 4), { rhythm: rhythm({ enabled: false }) }));
  assert.equal(legacy.scenes.find(({ id }) => id === "editorial-intro")?.revealFrames, 12);
  assert.equal(legacy.scenes[2].revealFrames, 12);
  assert.equal(legacy.scenes.at(-1)?.revealFrames, undefined);
});

test("fractional BPM is accepted and used for the beat grid", () => {
  const project = projectFor(shortNames.slice(0, 4), { rhythm: rhythm({ bpm: 127.5 }) });
  const result = rhythmFor(project);
  assert.equal(result.plan.beatDurationMs, 60000 / 127.5);
  assert.equal(videoProjectSchema.safeParse(project).success, true);
  const invalid = { ...project, editorial: { ...project.editorial, music: { ...project.editorial?.music,
    rhythm: rhythm({ bpm: 127.55 }) } } };
  assert.equal(videoProjectSchema.safeParse(invalid).success, false);
});

test("syncOffsetMs shifts every internal boundary without accumulating", () => {
  const base = projectFor(shortNames.slice(0, 4), { rhythm: rhythm({ bpm: 120 }) });
  const plus = projectFor(shortNames.slice(0, 4), { rhythm: rhythm({ bpm: 120, syncOffsetMs: 100 }) });
  const minus = projectFor(shortNames.slice(0, 4), { rhythm: rhythm({ bpm: 120, syncOffsetMs: -100 }) });

  const plusPlan = rhythmFor(plus).plan;
  assert.equal(plusPlan.scenes[0].endMs, 2100);
  assert.equal(plusPlan.scenes[0].durationFrames, 63);
  assert.equal(plusPlan.scenes[1].endMs - plusPlan.scenes[1].startMs, 2000);
  assert.equal(plusPlan.scenes[1].durationFrames, 60);
  assert.equal(plusPlan.totalMs, 16100);
  assert.equal(plusPlan.totalFrames, 483);

  const minusPlan = rhythmFor(minus).plan;
  assert.equal(minusPlan.scenes[0].actualBeats, 6);
  assert.equal(minusPlan.scenes[0].endMs, 2900);
  assert.equal(minusPlan.scenes[1].endMs - minusPlan.scenes[1].startMs, 2000);
  assert.equal(minusPlan.scenes[1].durationFrames, 60);
  assert.equal(minusPlan.totalMs, 16900);
  assert.equal(minusPlan.totalFrames, 507);

  const basePlan = rhythmFor(base).plan;
  assert.equal(plusPlan.totalBeats, basePlan.totalBeats);
  assert.equal(minusPlan.totalBeats, basePlan.totalBeats + 2);
});

test("negative offset cannot violate the first-scene reading minimum", () => {
  const project = projectFor(shortNames.slice(0, 4), { rhythm: rhythm({ bpm: 180, syncOffsetMs: -250 }) });
  const result = rhythmFor(project).plan;
  const first = result.scenes[0];
  assert.equal(first.actualBeats, 8);
  assert.ok(first.endMs - first.startMs >= 2000);
  assert.ok(first.durationFrames > 0);
  assert.deepEqual(result.scenes.slice(1).map(({ durationFrames }) => durationFrames).every((frames) => frames > 0), true);
});

test("sync offset schema enforces range and 10 ms step", () => {
  const base = projectFor(shortNames.slice(0, 2), { rhythm: rhythm() });
  for (const accepted of [-250, -10, 0, 10, 250]) {
    const project = { ...base, editorial: { ...base.editorial, music: { ...base.editorial?.music,
      rhythm: rhythm({ syncOffsetMs: accepted }) } } };
    assert.equal(videoProjectSchema.safeParse(project).success, true, `${accepted} ms`);
  }
  for (const rejected of [-260, -5, 5, 260]) {
    const project = { ...base, editorial: { ...base.editorial, music: { ...base.editorial?.music,
      rhythm: rhythm({ syncOffsetMs: rejected }) } } };
    assert.equal(videoProjectSchema.safeParse(project).success, false, `${rejected} ms`);
  }
});

test("fractional BPM and offset keep absolute frame boundaries within one frame", () => {
  const project = projectFor(shortNames.slice(0, 4), { rhythm: rhythm({ bpm: 127.5, syncOffsetMs: 30 }) });
  const result = rhythmFor(project).plan;
  const beatMs = 60000 / 127.5;
  let beatIndex = 0;
  for (const scene of result.scenes) {
    beatIndex += scene.actualBeats;
    const expectedEnd = result.leadInMs + beatIndex * beatMs + result.syncOffsetMs;
    assert.ok(Math.abs(scene.endMs - expectedEnd) < 1e-9);
    assert.equal(scene.fromFrame + scene.durationFrames, Math.round(scene.endMs * 30 / 1000));
    assert.ok(Math.abs((scene.fromFrame + scene.durationFrames) - scene.endMs * 30 / 1000) <= 0.5 + 1e-9);
  }
  assert.equal(result.scenes.reduce((total, scene) => total + scene.durationFrames, 0), result.totalFrames);
});

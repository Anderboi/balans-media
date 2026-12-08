import assert from "node:assert/strict";
import test from "node:test";
import {
  applyInteriorRhythmPreset, interiorPresetDurationMs, interiorRhythmPresetIds, interiorRhythmPresets,
} from "../src/lib/video/interior-rhythm-presets.ts";
import { planInteriorRhythm } from "../src/lib/video/interior-rhythm.ts";
import {
  defaultInteriorRhythm, interiorTemplate, newInteriorMedia, newInteriorScene, newInteriorSettings,
  newProject, videoProjectSchema, type InteriorSceneKind, type InteriorSettings,
} from "../src/lib/video/model.ts";

const kinds: InteriorSceneKind[] = ["space", "detail", "perspective", "atmosphere"];
const asset = (id: string) => ({ id, name: `${id}.jpg`, kind: "image" as const, durationMs: null });

function settings(): InteriorSettings {
  const value = newInteriorSettings();
  value.cover.media = { ...newInteriorMedia("cover"), assetId: "00000000-0000-4000-8000-000000000031" };
  value.cover.style = "minimal";
  value.cover.theme = "dark";
  value.scenes = kinds.map((kind, index) => ({
    ...newInteriorScene(kind, `00000000-0000-4000-8000-00000000004${index}`),
    media: { ...newInteriorMedia(kind), assetId: `00000000-0000-4000-8000-00000000004${index}`, focusX: 20 + index * 10 },
  }));
  value.outro.enabled = true;
  value.outro.phrase = "Финал";
  value.outro.media = { ...newInteriorMedia("outro"), assetId: "00000000-0000-4000-8000-000000000039" };
  value.music.rhythm = { ...defaultInteriorRhythm, enabled: true, bpm: 100, firstBeatMs: 0, syncOffsetMs: 10 };
  return value;
}

test("preset tables match the approved durations and beats", () => {
  assert.deepEqual(interiorRhythmPresets.portfolio.durations,
    { cover: 3000, space: 4000, detail: 3000, perspective: 4000, atmosphere: 4000, outro: 3000 });
  assert.deepEqual(interiorRhythmPresets.portfolio.beats,
    { cover: 6, space: 8, detail: 6, perspective: 8, atmosphere: 8, outro: 6 });
  assert.deepEqual(interiorRhythmPresets.editorial.durations,
    { cover: 2000, space: 2500, detail: 2000, perspective: 2500, atmosphere: 2500, outro: 2500 });
  assert.deepEqual(interiorRhythmPresets.editorial.beats,
    { cover: 4, space: 4, detail: 4, perspective: 4, atmosphere: 4, outro: 4 });
  assert.deepEqual(interiorRhythmPresets.social.durations,
    { cover: 1500, space: 2000, detail: 1600, perspective: 1800, atmosphere: 2000, outro: 2000 });
  assert.deepEqual(interiorRhythmPresets.social.beats,
    { cover: 2, space: 4, detail: 3, perspective: 3, atmosphere: 4, outro: 4 });
});

test("applying a preset changes only durations and beats", () => {
  const source = settings();
  const ids = source.scenes.map(({ id }) => id);
  const assets = source.scenes.map(({ media }) => media.assetId);
  const focus = source.scenes.map(({ media }) => [media.focusX, media.focusY]);
  const applied = applyInteriorRhythmPreset(source, "portfolio");
  assert.equal(applied.cover.media.durationMs, 3000);
  assert.deepEqual(applied.scenes.map(({ media }) => media.durationMs), [4000, 3000, 4000, 4000]);
  assert.equal(applied.outro.media?.durationMs, 3000);
  assert.deepEqual(applied.music.rhythm?.beats, interiorRhythmPresets.portfolio.beats);
  assert.equal(applied.music.rhythm?.enabled, true);
  assert.equal(applied.music.rhythm?.bpm, 100);
  assert.equal(applied.music.rhythm?.firstBeatMs, 0);
  assert.equal(applied.music.rhythm?.syncOffsetMs, 10);
  assert.deepEqual(applied.scenes.map(({ id }) => id), ids);
  assert.deepEqual(applied.scenes.map(({ media }) => media.assetId), assets);
  assert.deepEqual(applied.scenes.map(({ media }) => [media.focusX, media.focusY]), focus);
  assert.equal(applied.cover.style, "minimal");
  assert.equal(applied.cover.theme, "dark");
  assert.equal(applied.outro.phrase, "Финал");
});

test("movement, brands and sources survive a preset and JSON roundtrip", () => {
  const source = settings();
  source.cover.style = "pure";
  source.cover.title = "Тихий свет";
  source.cover.objectType = "Частный интерьер";
  source.cover.areaM2 = 87;
  source.scenes[0].media = { ...source.scenes[0].media, motion: "pan-x", motionIntensity: "strong", scale: 1.3 };
  source.scenes[1].media = { ...source.scenes[1].media, motion: "zoom-out", motionIntensity: "medium" };
  source.outro.branding = { enabled: true, name: "BALANS", align: "left", divider: true };
  const applied = applyInteriorRhythmPreset(source, "social");
  const project = videoProjectSchema.parse({
    ...newProject("Interior"), motionTemplateId: interiorTemplate, videoTemplateId: interiorTemplate,
    assets: [asset(source.scenes[0].media.assetId!)], interior: applied,
  });
  const reopened = videoProjectSchema.parse(JSON.parse(JSON.stringify(project)));
  assert.equal(reopened.interior?.cover.style, "pure");
  assert.equal(reopened.interior?.cover.title, "Тихий свет");
  assert.equal(reopened.interior?.cover.areaM2, 87);
  assert.equal(reopened.interior?.scenes[0].media.motionIntensity, "strong");
  assert.equal(reopened.interior?.scenes[0].media.scale, 1.3);
  assert.equal(reopened.interior?.scenes[1].media.motion, "zoom-out");
  assert.equal(reopened.interior?.outro.branding?.name, "BALANS");
  assert.deepEqual(reopened.interior?.music.rhythm?.beats, interiorRhythmPresets.social.beats);
  assert.equal("preset" in (reopened.interior ?? {}), false);
});

test("Editorial cover keeps its 2 s minimum even in Social", () => {
  const source = settings();
  source.cover.style = "editorial";
  source.cover.title = "Тихий свет";
  assert.equal(applyInteriorRhythmPreset(source, "social").cover.media.durationMs, 2000);
  source.cover.style = "pure";
  assert.equal(applyInteriorRhythmPreset(source, "social").cover.media.durationMs, 1500);
});

test("no-BPM preview is the sum of visible scene durations", () => {
  const source = settings();
  source.music.rhythm = { ...source.music.rhythm!, enabled: false };
  assert.equal(interiorPresetDurationMs(source, "editorial"), 2000 + 2500 + 2000 + 2500 + 2500 + 2500);
});

test("BPM preview uses the existing planner and has no accumulated boundary error", () => {
  for (const bpm of [80, 100, 128, 160]) {
    const source = settings();
    source.music.rhythm = { ...source.music.rhythm!, bpm };
    for (const id of interiorRhythmPresetIds) {
      const applied = applyInteriorRhythmPreset(source, id);
      const plan = planInteriorRhythm(applied, 30).plan;
      assert.equal(interiorPresetDurationMs(source, id), plan.totalMs);
      for (let index = 1; index < plan.scenes.length; index += 1) {
        assert.equal(plan.scenes[index].fromFrame, plan.scenes[index - 1].fromFrame + plan.scenes[index - 1].durationFrames);
      }
      assert.equal(plan.totalFrames, plan.scenes.at(-1)!.fromFrame + plan.scenes.at(-1)!.durationFrames);
    }
  }
});

test("new media is Soft, while old media stays without an intensity field", () => {
  assert.equal(newInteriorMedia("space").motionIntensity, "soft");
  assert.equal(newInteriorMedia("outro").motionIntensity, undefined);
  const old = newInteriorMedia("space");
  const { motionIntensity, ...legacy } = old;
  void motionIntensity;
  const source = settings();
  source.scenes[0].media = legacy;
  const project = videoProjectSchema.parse({
    ...newProject("Interior"), motionTemplateId: interiorTemplate, videoTemplateId: interiorTemplate,
    assets: [], interior: source,
  });
  assert.equal(project.interior?.scenes[0].media.motionIntensity, undefined);
});

test("presets preserve BPM enablement and can be followed by manual edits", () => {
  const source = settings();
  source.music.rhythm = { ...source.music.rhythm!, enabled: false };
  const applied = applyInteriorRhythmPreset(source, "portfolio");
  assert.equal(applied.music.rhythm?.enabled, false);
  applied.scenes[0].media.durationMs = 1234;
  applied.cover.media.durationMs = 2222;
  assert.equal(applied.scenes[0].media.durationMs, 1234);
  assert.equal(applied.cover.media.durationMs, 2222);
  assert.equal("preset" in applied, false);
});

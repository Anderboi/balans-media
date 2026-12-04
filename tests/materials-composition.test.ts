import assert from "node:assert/strict";
import test from "node:test";
import { audioVolume, buildEditPlan, missingAssets } from "../src/lib/video/edit-plan.ts";
import { montageSchema, newMaterialsSettings, newProject, videoProjectSchema, type VideoAsset, type VideoProject } from "../src/lib/video/model.ts";

function fixture(sampleCount = 7): VideoProject {
  const assets: VideoAsset[] = Array.from({ length: sampleCount + 2 }, (_, index) => ({
    id: `257af4e6-236a-4d0b-b96e-${String(index).padStart(12, "0")}`, name: `sample-${index}.png`, kind: "image", durationMs: null,
  }));
  return {
    ...newProject("Из чего собран этот интерьер"), motionTemplateId: "materials-composition", videoTemplateId: "materials-composition", assets,
    materials: {
      ...newMaterialsSettings(), interior: assets[0].id, moodboard: assets[1].id,
      samples: assets.slice(2).map(({ id }, index) => ({ assetId: id, title: `Материал ${index + 1}` })),
    },
  };
}

test("таймлайн образцов укладывается в заданные интервалы при 30 и 60 FPS", () => {
  for (const preset of ["vertical", "vertical60"] as const) {
    for (const sampleCount of [5, 6, 7]) {
      const project = fixture(sampleCount);
      for (const finale of ["none", "moodboard"] as const) {
        for (let bpm = 50; bpm <= 180; bpm++) {
          const plan = buildEditPlan({ ...project, preset, materials: { ...project.materials!, bpm, finale } });
          const { fps } = plan;
          const scenario = `${fps} FPS, ${bpm} BPM, ${sampleCount} образцов, финал ${finale}`;
          assert.equal(plan.issues.length, 0, scenario);
          assert.ok(plan.duration >= 11 * fps && plan.duration <= 14 * fps, scenario);
          const teaser = plan.scenes.filter(({ id }) => id.startsWith("teaser-"));
          assert.equal(teaser.length, sampleCount + 2, scenario);
          assert.ok(teaser.every(({ duration }) => duration >= 0.15 * fps && duration <= 0.2 * fps), scenario);
          const samples = plan.scenes.filter(({ id }) => id.startsWith("sample-"));
          assert.equal(samples.length, sampleCount, scenario);
          assert.ok(samples.every(({ duration, overlap, focusX, focusY }, index) => duration >= 0.7 * fps && duration <= fps
            && overlap === 0 && focusX === 50 && focusY === 50 && (!index || samples[index - 1].from + samples[index - 1].duration === samples[index].from)), scenario);
        }
      }
    }
  }
});

test("снимок шаблона сохраняет порядок, тайминг музыки и плавный финал", () => {
  const project = fixture();
  const track: VideoAsset = { id: "a462542e-f0de-4804-841e-3c8d3316efa2", name: "beat.wav", kind: "audio", durationMs: 18_000 };
  project.assets.push(track);
  project.music = { assetId: track.id, gain: 0.4 };
  project.materials = { ...project.materials!, firstBeatMs: 500, finale: "moodboard" };
  const plan = buildEditPlan(project);
  assert.deepEqual(buildEditPlan(project), plan);
  assert.deepEqual(videoProjectSchema.parse(JSON.parse(JSON.stringify(project))), project);
  assert.equal(plan.scenes.find(({ id }) => id === "moodboard")?.overlap, 9);
  assert.equal(plan.scenes.at(-1)?.duration, 30);
  assert.equal(plan.scenes.at(-1)?.assetId, project.materials.moodboard);
  assert.deepEqual(plan.scenes.filter(({ id }) => id.startsWith("sample-")).map(({ assetId }) => assetId),
    project.materials.samples.map(({ assetId }) => assetId));
  const music = plan.audio[0];
  assert.equal(music.trim, 15);
  assert.equal(audioVolume(music, 0, undefined), music.gain);
  assert.ok(audioVolume(music, music.dips![0], undefined) < music.gain);
  assert.equal(audioVolume(music, plan.duration - 1, undefined), 0);
  const saved = { project, output: { path: "videos/demo.mp4", project, editPlan: plan } };
  assert.deepEqual(montageSchema.parse(JSON.parse(JSON.stringify(saved))), saved);
  assert.equal(montageSchema.parse({ project: newProject() }).project.motionTemplateId, "clay-story");
});

test("композиция выявляет недостающие исходники, слишком короткую музыку и несовместимый формат", () => {
  const project = fixture();
  assert.equal(missingAssets(buildEditPlan(project), {}).length, project.assets.length);
  assert.equal(videoProjectSchema.safeParse({ ...project, preset: "square" }).success, false);
  assert.equal(buildEditPlan({ ...project, materials: { ...project.materials!, samples: [] } }).issues[0].level, "error");
  const music: VideoAsset = { id: "fc5d2668-fc46-4840-abed-6f21a9829429", name: "beat.wav", kind: "audio", durationMs: 1000 };
  project.assets.push(music);
  project.music = { assetId: music.id, gain: 1 };
  assert.equal(buildEditPlan(project).issues[0].level, "warning");
  assert.equal(buildEditPlan({ ...project, materials: { ...project.materials!, firstBeatMs: 1000 } }).issues[0].level, "error");
});

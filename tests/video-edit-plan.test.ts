import assert from "node:assert/strict";
import test from "node:test";
import { audioVolume, buildEditPlan, missingAssets } from "../src/lib/video/edit-plan.ts";
import { newProject, sceneFromAsset, videoProjectSchema, type VideoAsset } from "../src/lib/video/model.ts";

const picture: VideoAsset = { id: "95a95e3c-7eff-4814-9de2-56378f5ac541", name: "frame.png", kind: "image", durationMs: null };
const clip: VideoAsset = { id: "abf842e5-b835-44a7-b3d1-c146e2b37b30", name: "clip.mp4", kind: "video", durationMs: 1500 };
const sound: VideoAsset = { id: "4df69ed7-4c0d-4cae-a520-0ed42fbeacf4", name: "tone.wav", kind: "audio", durationMs: 1000 };

test("монтаж детерминирован и рассчитывает перекрытие в целых кадрах", () => {
  const project = {
    ...newProject("Свет"), preset: "square" as const, assets: [picture, clip], outro: "Вывод",
    scenes: [sceneFromAsset(picture, picture.id), {
      ...sceneFromAsset(clip, clip.id), durationMs: 2000, trimMs: 500, fit: "contain" as const,
      focusX: 75, transition: "fade" as const, lengthMode: "loop" as const,
    }],
  };
  const plan = buildEditPlan(project);
  assert.deepEqual(buildEditPlan(project), plan);
  assert.equal(plan.width, 1080);
  assert.equal(plan.height, 1080);
  assert.equal(plan.duration, 199);
  assert.deepEqual(plan.scenes.map(({ from, duration, overlap }) => [from, duration, overlap]), [[0, 90, 0], [79, 60, 11], [139, 60, 0]]);
  assert.equal(plan.scenes[1].mediaFrames, 30);
  assert.equal(plan.scenes[1].trim, 15);
  assert.equal(plan.scenes[1].fit, "contain");
  assert.equal(plan.scenes[1].focusX, 75);
  assert.deepEqual(videoProjectSchema.parse(JSON.parse(JSON.stringify(project))), project);
});

test("сборка сообщает о коротком клипе и недоступных исходниках", () => {
  const plan = buildEditPlan({
    ...newProject(), assets: [clip], scenes: [
      { ...sceneFromAsset(clip, clip.id), durationMs: 2000, trimMs: 500 },
      sceneFromAsset(picture, picture.id),
    ],
  });
  assert.equal(plan.duration, 30);
  assert.deepEqual(plan.issues.map(({ level }) => level), ["warning", "error"]);
  assert.deepEqual(missingAssets(plan, {}), [clip.id]);
  assert.deepEqual(missingAssets(plan, { [clip.id]: "loaded" }), []);
});

test("метки SRT и огибающие аудио используют кадры сцены", () => {
  const plan = buildEditPlan({
    ...newProject(), assets: [picture, sound], scenes: [sceneFromAsset(picture, picture.id)],
    music: { assetId: sound.id, gain: 0.4 }, narration: { assetId: sound.id, gain: 0.8 },
    captions: [{ text: "Свет", startMs: 100, endMs: 650 }],
  });
  assert.deepEqual(plan.captions, [{ text: "Свет", from: 3, to: 20 }]);
  const [voice, music] = plan.audio;
  assert.equal(audioVolume(music, 0, voice), 0);
  assert.ok(Math.abs(audioVolume(music, 12, voice) - 0.14) < 0.0001);
  assert.equal(audioVolume(music, 30, voice), 0);
});

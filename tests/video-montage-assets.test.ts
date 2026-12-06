import assert from "node:assert/strict";
import test from "node:test";
import { buildEditPlan, describeMissingSources, missingAssets } from "../src/lib/video/edit-plan.ts";
import { newProject, sceneFromAsset, videoProjectSchema, type VideoAsset, type VideoProject } from "../src/lib/video/model.ts";

const clip: VideoAsset = {
  id: "11111111-1111-4111-8111-111111111111", name: "clip.mp4", kind: "video", durationMs: 3000,
};

function projectWith(scenesAsset = clip, extra: VideoAsset[] = []): VideoProject {
  return videoProjectSchema.parse({
    ...newProject("QA"), assets: [scenesAsset, ...extra],
    scenes: [sceneFromAsset(scenesAsset, "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa")],
  });
}

test("available sources are not reported missing and real gaps stay blocked", () => {
  const project = projectWith();
  const plan = buildEditPlan(project);
  assert.deepEqual(missingAssets(plan, {}), [clip.id]);
  assert.deepEqual(missingAssets(plan, { [clip.id]: "blob:ready" }), []);
  const details = describeMissingSources(plan, {}, project.assets);
  assert.equal(details.length, 1);
  assert.equal(details[0].name, "clip.mp4");
  assert.equal(details[0].kind, "video");
  assert.deepEqual(details[0].references, ["Сцена 1"]);
  assert.match(details[0].action, /Загрузите файл/);
});

test("unused assets and old references do not block assembly", () => {
  const unused: VideoAsset = { id: "22222222-2222-4222-8222-222222222222", name: "unused.jpg", kind: "image", durationMs: null };
  const project = projectWith(clip, [unused]);
  const plan = buildEditPlan(project);
  assert.deepEqual(missingAssets(plan, { [clip.id]: "blob:ready" }), []);
  assert.deepEqual(describeMissingSources(plan, { [clip.id]: "blob:ready" }, project.assets), []);
});

test("replacing a scene source moves the plan and diagnostics to the new asset", () => {
  const replacement: VideoAsset = {
    id: "33333333-3333-4333-8333-333333333333", name: "replacement.mp4", kind: "video", durationMs: 5000,
  };
  const project = projectWith();
  const replaced = videoProjectSchema.parse({
    ...project, assets: [replacement],
    scenes: project.scenes.map((scene) => ({ ...scene, assetId: replacement.id, durationMs: 2000 })),
  });
  const plan = buildEditPlan(replaced);
  assert.deepEqual(missingAssets(plan, {}), [replacement.id]);
  const details = describeMissingSources(plan, {}, replaced.assets);
  assert.deepEqual(details.map(({ name }) => name), ["replacement.mp4"]);
  assert.equal(details.some(({ id }) => id === clip.id), false);
});

test("working-folder assets suggest restoring access and saved projects round-trip", () => {
  const relative: VideoAsset = { ...clip, id: "44444444-4444-4444-8444-444444444444", relativePath: "videos/clip.mp4" };
  const project = projectWith(relative);
  const plan = buildEditPlan(project);
  const details = describeMissingSources(plan, {}, project.assets);
  assert.match(details[0].action, /рабочей папке/);
  const saved = videoProjectSchema.parse(JSON.parse(JSON.stringify(project)));
  assert.equal(saved.assets[0].relativePath, "videos/clip.mp4");
  assert.equal(saved.scenes[0].assetId, relative.id);
  assert.deepEqual(missingAssets(buildEditPlan(saved), { [relative.id]: "blob:ready" }), []);
});

test("music diagnostics include the audio role", () => {
  const music: VideoAsset = { id: "55555555-5555-4555-8555-555555555555", name: "music.mp3", kind: "audio", durationMs: 8000 };
  const project = videoProjectSchema.parse({ ...projectWith(), assets: [clip, music], music: { assetId: music.id, gain: 0.25 } });
  const plan = buildEditPlan(project);
  const details = describeMissingSources(plan, { [clip.id]: "blob:ready" }, project.assets);
  assert.deepEqual(details.map(({ name, kind, references }) => [name, kind, references]), [
    ["music.mp3", "audio", ["Аудио · Музыка"]],
  ]);
});

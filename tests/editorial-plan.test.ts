import assert from "node:assert/strict";
import test from "node:test";
import { buildEditPlan, missingAssets } from "../src/lib/video/edit-plan.ts";
import { editorialTemplate, newEditorialMedia, newEditorialSettings, newProject, videoProjectSchema, type VideoProject } from "../src/lib/video/model.ts";

const image = "18ccb524-7034-4bd3-8284-2076ed38a791";
const clip = "ac778b76-bb18-43c0-83f4-6170f512f67c";
const song = "77249956-8210-4a3d-b56d-a190353f0d1f";
const material = "24990b76-f06f-4ba4-a1fd-4a761bf21efd";

function fixture(): VideoProject {
  const settings = newEditorialSettings();
  return {
    ...newProject("Сочетание материалов"), motionTemplateId: editorialTemplate, videoTemplateId: editorialTemplate,
    editorial: { ...settings, intro: { ...settings.intro, assetId: image }, board: { ...settings.board, assetId: image },
      items: [{ id: material, name: "Травертин", description: "Камень для столешницы",
        media: { ...newEditorialMedia(1500), assetId: clip, trimMs: 1000, endMs: 2500, volume: 0.5 } }],
      music: { startMs: 2000, fadeInMs: 300, fadeOutMs: 500 },
    },
    assets: [
      { id: image, name: "room.jpg", kind: "image", durationMs: null },
      { id: clip, name: "stone.mp4", kind: "video", durationMs: 3000 },
      { id: song, name: "sound.mp3", kind: "audio", durationMs: 30000 },
    ],
    music: { assetId: song, gain: 0.25 },
  };
}

test("Material Composition round trips and shares one plan for the scene order, trim, music and asset reuse", () => {
  const project = fixture();
  const plan = buildEditPlan(videoProjectSchema.parse(JSON.parse(JSON.stringify(project))));
  assert.deepEqual(plan.issues, []);
  assert.deepEqual(plan.scenes.map(({ id, from }) => [id, from]), [
    ["editorial-intro", 0], ["editorial-board", 72], [material, 144], ["editorial-outro", 189],
  ]);
  assert.equal(plan.duration, 279);
  assert.equal(plan.scenes[2].trim, 30);
  assert.equal(plan.scenes[2].volume, 0.5);
  assert.deepEqual(missingAssets(plan, { [image]: true, [song]: true }), [clip]);
  assert.deepEqual(plan.audio.map(({ trim, fadeIn, fade }) => [trim, fadeIn, fade]), [[60, 9, 15]]);
});

test("Material Composition rejects a video board and a trim shorter than the material scene", () => {
  const project = fixture();
  project.editorial!.board.assetId = clip;
  project.editorial!.items[0].media.endMs = 2000;
  assert.deepEqual(buildEditPlan(project).issues.map(({ message }) => message), [
    "Общая композиция — выберите изображение.", "Материал 1 — проверьте начало, конец и длительность видео.",
  ]);
  assert.equal(videoProjectSchema.safeParse({ ...project, preset: "vertical60" }).success, false);
});

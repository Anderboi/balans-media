import assert from "node:assert/strict";
import test from "node:test";
import { buildEditPlan, planAssetIds } from "../src/lib/video/edit-plan.ts";
import { buildInteriorPlan } from "../src/lib/video/interior-plan.ts";
import {
  interiorTemplate, newInteriorMedia, newInteriorScene, newInteriorSettings, newProject,
  videoProjectSchema, type InteriorSettings, type VideoAsset, type VideoProject,
} from "../src/lib/video/model.ts";

const ids = Array.from({ length: 8 }, (_, index) => `00000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`);
const image = (id = ids[0], name = "room.jpg"): VideoAsset => ({ id, name, kind: "image", durationMs: null });
const clip = (id = ids[1]): VideoAsset => ({ id, name: "clip.mp4", kind: "video", durationMs: 6000 });
const music = (id = ids[7]): VideoAsset => ({ id, name: "music.mp3", kind: "audio", durationMs: 30_000 });
const branding = { enabled: false, name: "", align: "left" as const, divider: false };

function settingsFor(): InteriorSettings {
  const settings = newInteriorSettings();
  settings.cover.media = { ...newInteriorMedia("cover"), assetId: ids[0] };
  settings.cover.title = "Квартира, где архитектура говорит тихо";
  settings.scenes = [
    { id: ids[2], kind: "space", media: { ...newInteriorMedia("space"), assetId: ids[0] }, caption: "" },
    { id: ids[3], kind: "detail", media: { ...newInteriorMedia("detail"), assetId: ids[0] }, caption: "" },
  ];
  settings.outro = { enabled: true, phrase: "Тишина как материал", branding };
  return settings;
}

function project(settings = settingsFor(), assets: VideoAsset[] = [image(), music()], extra: Partial<VideoProject> = {}): VideoProject {
  return videoProjectSchema.parse({
    ...newProject("Interior"), motionTemplateId: interiorTemplate, videoTemplateId: interiorTemplate,
    assets, interior: settings, ...extra,
  });
}

test("interior project accepts an empty text cover and no body scenes", () => {
  const settings = newInteriorSettings();
  settings.cover.media.assetId = ids[0];
  settings.cover.title = "";
  settings.cover.area = "";
  settings.cover.location = "";
  settings.cover.project = "";
  settings.outro.enabled = false;
  const plan = buildInteriorPlan(project(settings));
  assert.equal(plan.scenes.length, 1);
  assert.equal(plan.scenes[0].id, "interior-cover");
  assert.equal(plan.interior?.cover?.title, "");
});

test("interior plan keeps cover, body order and outro with normal durations", () => {
  const plan = buildEditPlan(project());
  assert.equal(plan.scenes.length, 4);
  assert.deepEqual(plan.scenes.map(({ id }) => id), ["interior-cover", ids[2], ids[3], "interior-outro"]);
  assert.equal(plan.scenes[0].duration, 72);
  assert.equal(plan.scenes[1].duration, 78);
  assert.equal(plan.scenes[2].duration, 60);
  assert.equal(plan.scenes[3].duration, 78);
  assert.equal(plan.duration, 288);
  assert.equal(plan.interior?.outro?.brand, "");
});

test("cover and outro can be disabled independently", () => {
  const settings = settingsFor();
  settings.cover.enabled = false;
  settings.outro.enabled = false;
  const plan = buildInteriorPlan(project(settings));
  assert.deepEqual(plan.scenes.map(({ id }) => id), [ids[2], ids[3]]);
  assert.equal(plan.interior?.cover, null);
  assert.equal(plan.interior?.outro, null);
  assert.equal(plan.scenes[0].from, 0);
});

test("perspective carries a second source into the plan and asset diagnostics", () => {
  const settings = settingsFor();
  settings.scenes = [{ id: ids[4], kind: "perspective", media: { ...newInteriorMedia("perspective"), assetId: ids[0] },
    second: { ...newInteriorMedia("detail"), assetId: ids[1] }, caption: "" }];
  const plan = buildInteriorPlan(project(settings, [image(), clip(), music()]));
  assert.equal(plan.scenes[1].secondary?.assetId, ids[1]);
  assert.equal(plan.scenes[1].secondary?.kind, "video");
  assert.ok(planAssetIds(plan).includes(ids[1]));
});

test("perspective without the second source is a plan error, not a silent duplicate", () => {
  const settings = settingsFor();
  settings.scenes = [{ id: ids[4], kind: "perspective", media: { ...newInteriorMedia("perspective"), assetId: ids[0] },
    second: { ...newInteriorMedia("detail") }, caption: "" }];
  const plan = buildInteriorPlan(project(settings));
  assert.ok(plan.issues.some(({ level, message }) => level === "error" && message.includes("второе")));
  assert.equal(plan.scenes[1].secondary, undefined);
});

test("BPM sync uses absolute beats and direct cuts", () => {
  const settings = settingsFor();
  settings.music.rhythm = { enabled: true, bpm: 120, firstBeatMs: 0, syncOffsetMs: 0,
    beats: { cover: 4, space: 4, detail: 3, perspective: 4, atmosphere: 6, outro: 4 } };
  const plan = buildInteriorPlan(project(settings, [image(), music()], { music: { assetId: ids[7], gain: 0.5 } }));
  assert.deepEqual(plan.scenes.map(({ duration }) => duration), [90, 60, 60, 60]);
  assert.ok(plan.scenes.every(({ revealFrames }) => revealFrames === 0));
  assert.equal(plan.duration, 270);
  assert.equal(plan.audio[0].duration, 270);
});

test("sync offset shifts boundaries without accumulating", () => {
  const settings = settingsFor();
  settings.music.rhythm = { enabled: true, bpm: 96, firstBeatMs: 0, syncOffsetMs: 100,
    beats: { cover: 4, space: 4, detail: 3, perspective: 4, atmosphere: 6, outro: 4 } };
  const plan = buildInteriorPlan(project(settings, [image(), music()], { music: { assetId: ids[7], gain: 0.5 } }));
  const boundaries = plan.scenes.map(({ from, duration }) => from + duration);
  assert.equal(boundaries.at(-1), Math.round((2500 + 2500 + 1875 + 2500) * 30 / 1000) + 3);
  assert.equal(plan.scenes[0].duration, 78);
});

test("video sources use existing trim and reject a clip shorter than the scene", () => {
  const settings = settingsFor();
  settings.scenes = [{ id: ids[5], kind: "space", media: { ...newInteriorMedia("space"), assetId: ids[1], trimMs: 1000 }, caption: "" }];
  const plan = buildInteriorPlan(project(settings, [image(), clip(), music()]));
  assert.equal(plan.scenes[1].trim, 30);
  assert.equal(plan.scenes[1].kind, "video");

  settings.scenes[0].media.durationMs = 7000;
  const broken = buildInteriorPlan(project(settings, [image(), clip(), music()]));
  assert.ok(broken.issues.some(({ level }) => level === "error"));
});

test("text lengths and vertical format are enforced by the project schema", () => {
  const settings = settingsFor();
  settings.cover.title = "x".repeat(101);
  assert.equal(videoProjectSchema.safeParse({ ...newProject("Interior"), motionTemplateId: interiorTemplate,
    videoTemplateId: interiorTemplate, assets: [image()], interior: settings }).success, false);
  settings.cover.title = "";
  assert.equal(videoProjectSchema.safeParse({ ...newProject("Interior"), motionTemplateId: interiorTemplate,
    videoTemplateId: interiorTemplate, preset: "square", assets: [image()], interior: settings }).success, false);
});

test("a generated scene has a stable unique id and the expected defaults", () => {
  const space = newInteriorScene("space", ids[0]);
  const detail = newInteriorScene("detail", ids[0]);
  assert.notEqual(space.id, detail.id);
  assert.equal(space.media.durationMs, 2600);
  assert.equal(space.media.motion, "zoom-out");
  assert.equal(detail.media.scale, 1.6);
  assert.equal(detail.media.motion, "still");
  assert.ok(newInteriorScene("perspective").second);
});

test("interior project survives a save and reopen JSON roundtrip", () => {
  const settings = settingsFor();
  settings.music.rhythm = { enabled: true, bpm: 96, firstBeatMs: 400, syncOffsetMs: -100,
    beats: { cover: 4, space: 4, detail: 3, perspective: 4, atmosphere: 6, outro: 4 } };
  settings.outro.branding = { enabled: true, name: "БЮРО «ТОЧКА»", align: "center", divider: true };
  const saved = project(settings, [image(), music()], { music: { assetId: ids[7], gain: 0.4 } });
  const reopened = videoProjectSchema.parse(JSON.parse(JSON.stringify(saved)));
  assert.equal(reopened.interior?.cover.title, settings.cover.title);
  assert.equal(reopened.interior?.scenes.length, 2);
  assert.equal(reopened.interior?.scenes[1].media.assetId, ids[0]);
  assert.equal(reopened.interior?.music.rhythm?.bpm, 96);
  assert.equal(reopened.interior?.music.rhythm?.syncOffsetMs, -100);
  assert.equal(reopened.interior?.outro.branding?.name, "БЮРО «ТОЧКА»");
  assert.equal(reopened.music?.gain, 0.4);
});

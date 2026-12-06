import assert from "node:assert/strict";
import test from "node:test";
import { missingAssets } from "../src/lib/video/edit-plan.ts";
import { demoAssets, demoScene, demoScenes } from "../src/lib/video/scene-demo.ts";
import { compileSceneTimeline } from "../src/lib/video/scene-plan.ts";

test("the five layouts compile from JSON, including Duo, overlapping transitions and F02", () => {
  const serialized = structuredClone(demoScenes);
  const scene = (layoutId: string) => serialized.find((item) => item.layoutId === layoutId)!;
  scene("S01").mediaSlots.detail.assetId = "test-frame";
  const plan = compileSceneTimeline(JSON.parse(JSON.stringify(serialized)), demoAssets);
  assert.deepEqual(plan.issues, []);
  assert.equal(plan.duration, 306);
  assert.deepEqual(plan.universal?.map(({ layoutId, from, overlap }) => [layoutId, from, overlap]), [
    ["F01", 0, 0], ["F02", 66, 0], ["E02", 120, 12], ["S01", 186, 0], ["M01", 240, 12],
  ]);
  assert.deepEqual(missingAssets(plan, { palette: "image" }), ["test-frame"]);

  const reordered = [scene("M01"), { ...scene("S01"), durationInFrames: 45 }, scene("F01"), scene("E02")];
  const updated = compileSceneTimeline(reordered, demoAssets);
  assert.deepEqual(updated.universal?.map(({ layoutId, from, durationInFrames }) => [layoutId, from, durationInFrames]), [
    ["M01", 0, 66], ["S01", 66, 45], ["F01", 111, 66], ["E02", 165, 66],
  ]);
  assert.equal(updated.duration, 231);
});

test("Duo requires both slots and Cinema rejects pan over a contained image", () => {
  const duo = { ...demoScenes[3], mediaSlots: { main: demoScenes[3].mediaSlots.main } };
  const cinema = { ...demoScenes[2], motion: { main: "pan-x" } };
  const issues = compileSceneTimeline([duo, cinema], demoAssets).issues;
  assert(issues.some(({ message }) => message.includes("mediaSlots.detail")));
  assert(issues.some(({ message }) => message.includes("motion.main")));
});

test("a landscape video slot respects trim and supplies a second source for Duo", () => {
  const video = { ...demoAssets[1], kind: "video" as const, id: "clip", durationMs: 2000 };
  const source = demoScenes[3];
  const duo = { ...source, durationInFrames: 45, mediaSlots: {
    ...source.mediaSlots, detail: { ...source.mediaSlots.detail, assetId: video.id, trimInFrames: 15 },
  } };
  const plan = compileSceneTimeline([duo], [...demoAssets, video]);
  assert.deepEqual(plan.issues, []);
  assert.equal(plan.universal?.[0].mediaSlots.detail.kind, "video");
  const tooLong = compileSceneTimeline([{ ...duo, durationInFrames: 46 }], [...demoAssets, video]);
  assert(tooLong.issues.some(({ message }) => message.includes("клип короче")));
});

test("F02 compiles with its default params and zoom-in motion", () => {
  const source = demoScene("F02");
  assert.equal(source.motion.main, "zoom-in");
  const plan = compileSceneTimeline([{ ...source, layoutParams: {} }], demoAssets);
  assert.deepEqual(plan.issues, []);
  const compiled = plan.universal?.[0];
  assert.equal(compiled?.layoutId, "F02");
  assert.deepEqual(compiled?.layoutParams, { appearance: "gradient", alignment: "left", textColor: "light" });
  assert.equal(compiled?.mediaSlots.main.fit, "cover");
});

test("F02 validates media, title, fit, text limits and layout params", () => {
  const base = demoScene("F02");
  const missingMedia = { ...base, id: "f02-media", mediaSlots: {} };
  const missingTitle = { ...base, id: "f02-title", textSlots: {} };
  const badFit = structuredClone(base);
  badFit.id = "f02-fit";
  badFit.mediaSlots.main.fit = "contain";
  const tooLong = { ...base, id: "f02-text", textSlots: { title: "я".repeat(66), description: "я".repeat(41) } };
  const badParams = { ...base, id: "f02-params", layoutParams: { appearance: "blur" } };
  const issues = compileSceneTimeline([missingMedia, missingTitle, badFit, tooLong, badParams], demoAssets).issues;
  assert(issues.some(({ message }) => message.includes("mediaSlots.main") && message.includes("Добавьте")));
  assert(issues.some(({ message }) => message.includes("textSlots.title")));
  assert(issues.some(({ message }) => message.includes("mediaSlots.main") && message.includes("кадрирование")));
  assert(issues.some(({ message }) => message.includes("textSlots.title") && message.includes("65")));
  assert(issues.some(({ message }) => message.includes("textSlots.description") && message.includes("40")));
  assert(issues.some(({ message }) => message.includes("layoutParams.appearance")));
});

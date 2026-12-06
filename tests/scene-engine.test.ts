import assert from "node:assert/strict";
import test from "node:test";
import { missingAssets } from "../src/lib/video/edit-plan.ts";
import { demoAssets, demoScenes } from "../src/lib/video/scene-demo.ts";
import { compileSceneTimeline } from "../src/lib/video/scene-plan.ts";

test("the four layouts compile from JSON, including both Duo assets and overlapping transitions", () => {
  const serialized = structuredClone(demoScenes);
  serialized[2].mediaSlots.detail.assetId = "test-frame";
  const plan = compileSceneTimeline(JSON.parse(JSON.stringify(serialized)), demoAssets);
  assert.deepEqual(plan.issues, []);
  assert.equal(plan.duration, 240);
  assert.deepEqual(plan.universal?.map(({ layoutId, from, overlap }) => [layoutId, from, overlap]), [
    ["F01", 0, 0], ["E02", 54, 12], ["S01", 120, 0], ["M01", 174, 12],
  ]);
  assert.deepEqual(missingAssets(plan, { palette: "image" }), ["test-frame"]);

  const reordered = [serialized[3], { ...serialized[2], durationInFrames: 45 }, serialized[0], serialized[1]];
  const updated = compileSceneTimeline(reordered, demoAssets);
  assert.deepEqual(updated.universal?.map(({ layoutId, from, durationInFrames }) => [layoutId, from, durationInFrames]), [
    ["M01", 0, 66], ["S01", 66, 45], ["F01", 111, 66], ["E02", 165, 66],
  ]);
  assert.equal(updated.duration, 231);
});

test("Duo requires both slots and Cinema rejects pan over a contained image", () => {
  const duo = { ...demoScenes[2], mediaSlots: { main: demoScenes[2].mediaSlots.main } };
  const cinema = { ...demoScenes[1], motion: { main: "pan-x" } };
  const issues = compileSceneTimeline([duo, cinema], demoAssets).issues;
  assert(issues.some(({ message }) => message.includes("mediaSlots.detail")));
  assert(issues.some(({ message }) => message.includes("motion.main")));
});

test("a landscape video slot respects trim and supplies a second source for Duo", () => {
  const video = { ...demoAssets[1], kind: "video" as const, id: "clip", durationMs: 2000 };
  const source = demoScenes[2];
  const duo = { ...source, durationInFrames: 45, mediaSlots: {
    ...source.mediaSlots, detail: { ...source.mediaSlots.detail, assetId: video.id, trimInFrames: 15 },
  } };
  const plan = compileSceneTimeline([duo], [...demoAssets, video]);
  assert.deepEqual(plan.issues, []);
  assert.equal(plan.universal?.[0].mediaSlots.detail.kind, "video");
  const tooLong = compileSceneTimeline([{ ...duo, durationInFrames: 46 }], [...demoAssets, video]);
  assert(tooLong.issues.some(({ message }) => message.includes("клип короче")));
});

import assert from "node:assert/strict";
import test from "node:test";
import { compatible, matchSource, type Candidate } from "../src/lib/video/source-recovery.ts";
import type { VideoAsset } from "../src/lib/video/model.ts";

const photo: VideoAsset = {
  id: "cover", name: "Фото.png", kind: "image", durationMs: null,
  dimensions: { width: 800, height: 1200 },
};
function candidate(path: string, info = photo): Candidate {
  return { path, info, file: new File(["test"], info.name) };
}

test("unique case-insensitive filename and compatible dimensions allow a moved image", () => {
  const moved = candidate("Root/new/фото.PNG", { ...photo, name: "фото.PNG" });
  assert.equal(matchSource(photo, [moved]).selected, moved);
  assert.equal(matchSource(photo, [candidate("Root/2.png", { ...photo, name: "2.png" })]).choices.length, 0);
});

test("duplicate names require a choice unless a single complete saved path matches", () => {
  const a = candidate("Root/A/Фото.png");
  const b = candidate("Root/BA/Фото.png");
  const saved = { ...photo, relativePath: "a/Фото.png" };
  assert.equal(matchSource(photo, [a, b]).selected, undefined);
  assert.equal(matchSource(saved, [b, a]).selected, a);
  assert.equal(matchSource(saved, [a, candidate("Root/copy/A/Фото.png")]).selected, undefined);
});

test("one file is not silently reused for distinct missing sources with the same name", () => {
  const other = { ...photo, id: "second" };
  const found = candidate("Root/Фото.png");
  const result = matchSource(photo, [found], [photo, other]);
  assert.equal(result.selected, undefined);
  assert.equal(result.choices.length, 1);
});

test("a corrupt or resized image is never preselected", () => {
  assert.equal(compatible(photo, { ...photo, dimensions: undefined }), false);
  assert.equal(compatible(photo, { ...photo, dimensions: { width: 1200, height: 800 } }), false);
  assert.equal(compatible({ ...photo, dimensions: undefined }, photo), true);
});

test("check duration, media kind and frame size for video and sound", () => {
  const video: VideoAsset = { ...photo, name: "Room.mp4", kind: "video", durationMs: 3400 };
  assert.equal(compatible(video, { ...video, kind: "audio" }), false);
  assert.equal(compatible(video, { ...video, durationMs: 3410 }), true);
  assert.equal(compatible(video, { ...video, dimensions: undefined }), false);
  const sound: VideoAsset = { id: "music", kind: "audio", name: "score.wav", durationMs: 4000 };
  assert.equal(compatible(sound, { ...sound, durationMs: 4051 }), false);
  assert.equal(compatible(sound, { ...sound, durationMs: null }), false);
  assert.equal(compatible(sound, sound), true);
});

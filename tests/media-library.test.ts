import assert from "node:assert/strict";
import test from "node:test";
import { libraryMatches, makeLocalMedia, mediaKind, mediaSource } from "../src/lib/media-library.ts";

test("Медиатека распознаёт поддерживаемые файлы и исключает пустые", () => {
  assert.equal(mediaKind("a.b.JPEG"), "image");
  assert.equal(mediaKind("Ролик.MOV"), "video");
  assert.equal(mediaKind("звук.m4a"), "audio");
  assert.equal(mediaKind("звук.mp3.txt"), undefined);
  assert.throws(() => makeLocalMedia("u", { file: new File([], "a.jpg") }));
});

test("Медиатека ищет по названию и имени файла с учётом готовности и формата Studio", () => {
  const row = makeLocalMedia("u", { file: new File(["1"], "shot.MOV") }, true, "Тёплый свет");
  assert.ok(libraryMatches(row, "ready", "  SHOT  теплый "));
  assert.ok(!libraryMatches(row, "video", "", ".mp4,.webm"));
  assert.ok(!libraryMatches(row, "image", ""));
  assert.ok(!libraryMatches({ ...row, ready: false }, "ready", ""));
});

test("Локальная копия повторно доступна, доступ к оригиналу запрашивается только явно", async () => {
  const file = new File(["audio"], "song.wav");
  assert.equal((await mediaSource(makeLocalMedia("u", { file }))).file, file);
  let calls = 0;
  const handle = { getFile: async () => file, requestPermission: async () => { calls++; return "denied"; } } as unknown as FileSystemFileHandle;
  const row = makeLocalMedia("u", { file, handle });
  assert.equal((await mediaSource(row)).handle, handle);
  assert.equal(calls, 0);
  await assert.rejects(mediaSource(row, true), /Нет доступа/);
  assert.equal(calls, 1);
});

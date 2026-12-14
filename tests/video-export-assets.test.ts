import assert from "node:assert/strict";
import test from "node:test";
import { buildEditPlan } from "../src/lib/video/edit-plan.ts";
import { newProject, sceneFromAsset, type VideoAsset } from "../src/lib/video/model.ts";
import { demoAssets, demoScene, demoUrls } from "../src/lib/video/scene-demo.ts";
import { compileSceneTimeline } from "../src/lib/video/scene-plan.ts";
import { snapshotExport, withExportAssets } from "../src/video/export-assets.ts";
import { diagnoseExport } from "../src/video/export-diagnostics.ts";

function fixture() {
  const image: VideoAsset = { id: "photo", name: "room.png", kind: "image", durationMs: null };
  const music: VideoAsset = { id: "music", name: "beat.wav", kind: "audio", durationMs: 10000 };
  const assets = [image, music];
  const plan = buildEditPlan({
    ...newProject(), assets, scenes: [sceneFromAsset(image, "first"), sceneFromAsset(image, "second")],
    music: { assetId: music.id, gain: 1 },
  });
  const files: Record<string, File> = {
    photo: new File(["original"], image.name, { type: "image/png" }),
    music: new File(["sound"], music.name, { type: "audio/wav" }),
  };
  return { plan, assets, files };
}

const readable = async (url: string) => { assert.ok((await fetch(url)).ok); };
const released = async (url: string) => { await assert.rejects(fetch(url)); };

test("export freezes the edit and owns URLs across preview cleanup, encoding and finalization", async () => {
  const input = fixture();
  const preview = URL.createObjectURL(input.files.photo);
  const snapshot = snapshotExport(input);
  const duration = input.plan.duration;
  input.plan.scenes[0].duration++;
  input.plan.duration++;
  input.files.photo = new File(["replacement"], "other.png");
  const urls = await withExportAssets(snapshot, new AbortController().signal, async (urls) => {
    assert.notEqual(urls.photo, preview);
    URL.revokeObjectURL(preview);
    assert.equal(await (await fetch(urls.photo)).text(), "original");
    await readable(urls.music);
    return urls;
  }, readable);
  assert.equal(snapshot.plan.duration, duration);
  assert.equal(snapshot.plan.scenes[0].duration, input.plan.scenes[0].duration - 1);
  assert.deepEqual(snapshot.checks.map((c) => c.assetId), ["photo", "music"]);
  assert.deepEqual(snapshot.checks[0].scenes.map((s) => s.id), ["first", "second"]);
  await Promise.all(Object.values(urls).map(released));
});

test("includes nested slots and secondary media, excludes unused examples", () => {
  const plan = compileSceneTimeline([demoScene("S01", "slide")], demoAssets);
  const demo = snapshotExport({ plan, assets: demoAssets, examples: demoUrls, files: {} });
  assert.deepEqual(demo.checks.map((c) => c.assetId), ["palette"]);
  assert.equal(demo.checks[0].scenes[0].id, "slide");
  const input = fixture();
  input.plan.scenes[0].secondary = { assetId: "pair", kind: "image", fit: "cover", focusX: 50, focusY: 50,
    scale: 1, trim: 0, volume: 0 };
  assert.equal(snapshotExport(input).checks.find((c) => c.assetId === "pair")?.scenes[0].id, "first");
});

test("cancelling while decoding releases the partial snapshot and never starts encoding", async () => {
  const controller = new AbortController();
  const snapshot = snapshotExport(fixture());
  let opened = "";
  await assert.rejects(withExportAssets(snapshot, controller.signal, async () => {
    assert.fail("unexpected render");
  }, async (url) => {
    opened = url;
    controller.abort();
  }), { name: "AbortError" });
  assert.ok(opened);
  await released(opened);
});

for (const mode of ["missing", "corrupt", "cancel", "renderer"]) {
  test(`${mode}: preflight, diagnostics and cleanup before retry`, async () => {
    const input = fixture();
    const controller = new AbortController();
    const opened: string[] = [];
    if (mode === "missing") delete input.files.music;
    const snapshot = snapshotExport(input);
    let called = false;
    await assert.rejects(withExportAssets(snapshot, controller.signal, async (urls) => {
      called = true;
      if (mode === "cancel") controller.abort();
      throw new Error("Failed to load " + urls.photo);
    }, async (url, kind) => {
      opened.push(url);
      if (mode === "corrupt" && kind === "audio") throw new Error("private decoder details");
    }), (error: Error) => {
      if (mode === "cancel") return error.name === "AbortError";
      const diagnostics = diagnoseExport({
        plan: snapshot.plan, hasAudio: true, bitrate: { sampleRate: 48000 }, assets: snapshot.checks, error,
        stage: "Подготовка ресурсов", remotionVersion: "test",
        environment: { secureContext: true, audioEncoder: true, videoEncoder: true },
      });
      assert.equal(diagnostics.failedAssetId, mode === "renderer" ? "photo" : "music");
      assert.match(diagnostics.summary, mode === "renderer" ? /room.png.*Сцена 1/ : /beat.wav.*Аудио/);
      assert.match(diagnostics.technical, /Remotion: test/);
      assert.doesNotMatch(diagnostics.technical, /blob:|private decoder details/);
      return true;
    });
    assert.equal(called, mode === "renderer" || mode === "cancel");
    assert.ok(opened.length);
    await Promise.all(opened.map(released));
    const retry = snapshotExport(fixture());
    await withExportAssets(retry, new AbortController().signal, async (urls) => {
      assert.ok(!opened.includes(urls.photo));
    }, readable);
  });
}

import assert from "node:assert/strict";
import test from "node:test";
import { audioVolume, buildEditPlan, missingAssets } from "../src/lib/video/edit-plan.ts";
import { defaultMaterialsV2, materialCaption, materialsV2Template, montageSchema, newMaterialsSettings, newProject, videoProjectSchema, type VideoAsset, type VideoProject } from "../src/lib/video/model.ts";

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

test("старые имена файлов скрыты, введённые подписи сохраняются и все кадры заполняют экран", () => {
  const project = fixture(5);
  const samples = project.materials!.samples;
  const files = project.assets.slice(2, 7);
  files[0].name = "Gemini_Generated_Image_test (3).jpg";
  samples[0].title = "Gemini_Generated_Image_test (3)";
  samples[1].title = files[1].name;
  files[2].name = "Светлый дуб.jpg";
  samples[2].title = "Светлый дуб";
  samples[2].customTitle = true;
  samples[3].title = "";
  samples[4].title = " Травертин ";
  project.materials!.finale = "moodboard";
  const plan = buildEditPlan(project);
  assert.equal(plan.issues.length, 0);
  assert.ok(plan.scenes.every(({ fit }) => fit === "cover"));
  assert.deepEqual(plan.scenes.filter(({ id }) => id.startsWith("sample-")).map(({ title }) => title),
    ["", "", "Светлый дуб", "", "Травертин"]);
  assert.equal(materialCaption({ ...samples[2], title: "Светлый " }, files[2].name), "Светлый ");
  assert.equal(videoProjectSchema.parse(project).materials?.samples[2].customTitle, true);
});

test("шрифты вступления и образцов независимо сохраняются в проекте и плане", () => {
  const project = fixture();
  assert.deepEqual(buildEditPlan(project).fonts, { intro: "pt-serif", labels: "golos" });
  project.materials!.fonts = { intro: "cormorant", labels: "pt-sans" };
  const plan = buildEditPlan(project);
  assert.deepEqual(plan.fonts, { intro: "cormorant", labels: "pt-sans" });
  const saved = { project, output: { path: "videos/demo.mp4", project, editPlan: plan } };
  assert.deepEqual(montageSchema.parse(JSON.parse(JSON.stringify(saved))), saved);
  assert.equal(videoProjectSchema.safeParse({ ...project, materials: { ...project.materials, fonts: { intro: "unknown", labels: "golos" } } }).success, false);
});

test("вторая композиция собирает 378 кадров, сохраняет исходники и возвращается к интерьеру", () => {
  const original = fixture(6);
  const previous = buildEditPlan(original);
  const project = videoProjectSchema.parse({ ...original, motionTemplateId: materialsV2Template, videoTemplateId: materialsV2Template });
  const plan = buildEditPlan(project);
  assert.deepEqual(plan.issues, []);
  assert.deepEqual([plan.width, plan.height, plan.fps, plan.duration], [1080, 1920, 30, 378]);
  assert.deepEqual(plan.scenes.map(({ from }) => from), [0, 36, 72, 108, 144, 180, 216, 252, 288, 360]);
  assert.equal(plan.scenes.at(-1)?.assetId, plan.scenes[0].assetId);
  assert.deepEqual(buildEditPlan(original), previous);
  assert.equal(videoProjectSchema.safeParse({ ...project, preset: "vertical60" }).success, false);
  assert.equal(montageSchema.parse(JSON.parse(JSON.stringify({ project }))).project.motionTemplateId, materialsV2Template);
});

test("вторая композиция ограничивает зум, убирает озвучку и ставит звуки на свои кадры", () => {
  const original = fixture(6);
  const sound: VideoAsset = { id: "a462542e-f0de-4804-841e-3c8d3316efa2", name: "wood.wav", kind: "audio", durationMs: 800 };
  original.assets.push(sound);
  original.assets[0].dimensions = { width: 2160, height: 3840 };
  const settings = original.materials!;
  settings.samples[0] = { ...settings.samples[0], use: "стены", sfx: sound.id, roomFocus: { x: 0.74, y: 0.20, zoom: 2.5 } };
  settings.version2 = { ...defaultMaterialsV2, whoosh: sound.id };
  const project = { ...original, motionTemplateId: materialsV2Template, narration: { assetId: sound.id, gain: 1 } } satisfies VideoProject;
  const plan = buildEditPlan(project);
  assert.equal(plan.materialsV2?.samples[0].focus.zoom, 2);
  assert.deepEqual(plan.audio.map(({ role, from, duration }) => [role, from, duration]),
    [["sfx", 36, 15], ["sfx", 81, 15], ["sfx", 288, 15]]);
  original.assets[0].dimensions = { width: 1080, height: 1920 };
  settings.version2.mode = "swatch-only";
  const swatches = buildEditPlan(project);
  assert.equal(swatches.materialsV2?.samples[0].focus.zoom, 1.4);
  assert.ok(swatches.scenes.filter(({ id }) => id.startsWith("sample-")).every(({ overlap }) => overlap === 0));
});

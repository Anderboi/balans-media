import assert from "node:assert/strict";
import test from "node:test";
import { buildEditorialPlan, buildEditorialPlanV2, splitEditorialOutroItems } from "../src/lib/video/editorial-plan.ts";
import { buildEditPlan } from "../src/lib/video/edit-plan.ts";
import {
  editorialTemplate, editorialV2Template, newEditorialMedia, newEditorialSettings,
  newEditorialSettingsV2, newProject, videoProjectSchema, type EditorialSettings, type VideoAsset,
} from "../src/lib/video/model.ts";

const image = (id: string, name = "image.jpg"): VideoAsset => ({ id, name, kind: "image", durationMs: null });
const video = (id: string, name = "clip.mp4"): VideoAsset => ({ id, name, kind: "video", durationMs: 5000 });

function item(id: string, name: string, assetId: string) {
  return { id, name, description: "", media: { ...newEditorialMedia(2000), assetId } };
}

function projectFor(template: string, settings: EditorialSettings, assets: VideoAsset[], names: string[]) {
  settings = {
    ...settings,
    items: names.map((name, index) => item(
      `00000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
      name,
      assets[Math.min(index + 2, assets.length - 1)].id,
    )),
  };
  return videoProjectSchema.parse({
    ...newProject("Общая композиция"), motionTemplateId: template, videoTemplateId: template,
    assets, editorial: settings,
  });
}

test("material-editorial keeps its previous plan shape", () => {
  const assets = [image("00000000-0000-4000-8000-000000000001"), image("00000000-0000-4000-8000-000000000002")];
  const settings: EditorialSettings = {
    ...newEditorialSettings(),
    board: { ...newEditorialSettings().board, assetId: assets[0].id, title: "Композиция", caption: "Подпись" },
    items: [item("00000000-0000-4000-8000-000000000003", "Лён", assets[1].id)],
  };
  const project = videoProjectSchema.parse({
    ...newProject("Обложка"), motionTemplateId: editorialTemplate, videoTemplateId: editorialTemplate,
    assets, editorial: settings,
  });
  const v1 = buildEditorialPlan(project);
  assert.equal(v1.scenes.length, 4);
  assert.equal(v1.scenes[1].duration, 72);
  assert.equal(v1.scenes[1].fit, "contain");
  assert.equal(v1.editorial?.variant, undefined);
  assert.equal(v1.editorial?.outroCards, undefined);
  assert.equal(v1.scenes.at(-1)?.id, "editorial-outro");
});

test("material-editorial-v2 defaults to a 2s cover board with direct cut", () => {
  const assets = [image("00000000-0000-4000-8000-000000000001"), image("00000000-0000-4000-8000-000000000002")];
  const project = videoProjectSchema.parse({
    ...newProject("Обложка"), motionTemplateId: editorialV2Template, videoTemplateId: editorialV2Template,
    assets, editorial: { ...newEditorialSettingsV2(), board: { ...newEditorialSettingsV2().board, assetId: assets[0].id },
      items: [item("00000000-0000-4000-8000-000000000003", "Лён", assets[1].id)] },
  });
  const plan = buildEditorialPlanV2(project);
  const board = plan.scenes[1];
  assert.equal(board.duration, 60);
  assert.deepEqual(board.scale, [1, 1.04]);
  assert.equal(board.revealFrames, 0);
  assert.equal(board.fit, "cover");
  assert.equal(plan.scenes.at(-1)?.id, "editorial-outro");
});

test("v2 board accepts video, keeps it silent, and contain does not auto-crop", () => {
  const clip = video("00000000-0000-4000-8000-000000000001");
  const still = image("00000000-0000-4000-8000-000000000002");
  const settings = newEditorialSettingsV2();
  const project = videoProjectSchema.parse({
    ...newProject("Обложка"), motionTemplateId: editorialV2Template, videoTemplateId: editorialV2Template,
    assets: [clip, still], editorial: { ...settings,
      board: { ...settings.board, assetId: clip.id, fit: "contain" },
      items: [item("00000000-0000-4000-8000-000000000003", "Лён", still.id)] },
  });
  const plan = buildEditorialPlanV2(project);
  assert.equal(plan.scenes[1].kind, "video");
  assert.equal(plan.scenes[1].volume, 0);
  assert.deepEqual(plan.scenes[1].scale, [1, 1]);
});

test("v2 splits ten long names into two sequential cards", () => {
  const assets = [image("00000000-0000-4000-8000-000000000001"), image("00000000-0000-4000-8000-000000000002")];
  const settings = newEditorialSettingsV2();
  const names = Array.from({ length: 10 }, (_, index) => `Материал с длинным названием ${index + 1}`);
  const project = projectFor(editorialV2Template, settings, assets, names);
  const plan = buildEditorialPlanV2(project);
  const cards = plan.editorial?.outroCards ?? [];
  assert.equal(cards.length, 2);
  assert.deepEqual(cards.map(({ itemIds }) => itemIds.length), [5, 5]);
  assert.ok(cards.every(({ itemIds }) => itemIds.length >= 3));
  assert.ok(plan.scenes.filter(({ id }) => id.startsWith("editorial-outro")).every(({ duration }) => duration >= 90));
  assert.deepEqual(cards.map(({ startIndex }) => startIndex), [0, 5]);
});

test("v2 keeps ten short names on one card", () => {
  const assets = [image("00000000-0000-4000-8000-000000000001"), image("00000000-0000-4000-8000-000000000002")];
  const names = ["Лён", "Дуб", "Шерсть", "Камень", "Керамика", "Латунь", "Травертин", "Мел", "Воск", "Стекло"];
  const plan = buildEditorialPlanV2(projectFor(editorialV2Template, newEditorialSettingsV2(), assets, names));
  assert.equal(plan.editorial?.outroCards?.length, 1);
  assert.equal(plan.scenes.at(-1)?.duration, 126);
});

test("split helper leaves 1-6 short names and splits long collections", () => {
  assert.deepEqual(splitEditorialOutroItems([{ name: "Лён" }, { name: "Дуб" }]).length, 1);
  assert.equal(splitEditorialOutroItems(Array.from({ length: 10 }, () => ({ name: "Очень длинное название материала" }))).length, 2);
});

test("v1 and v2 are both accepted by the project schema and v1 uses the old builder", () => {
  const assets = [image("00000000-0000-4000-8000-000000000001"), image("00000000-0000-4000-8000-000000000002")];
  const old = videoProjectSchema.parse({
    ...newProject("Обложка"), motionTemplateId: editorialTemplate, videoTemplateId: editorialTemplate,
    assets, editorial: newEditorialSettings(),
  });
  const next = videoProjectSchema.parse({
    ...newProject("Обложка"), motionTemplateId: editorialV2Template, videoTemplateId: editorialV2Template,
    assets, editorial: newEditorialSettingsV2(),
  });
  assert.equal(buildEditPlan(old).scenes.at(-1)?.id, "editorial-outro");
  assert.equal(buildEditPlan(next).editorial?.variant, "v2");
});

test("v2 survives a project JSON roundtrip and keeps music on the extended plan", () => {
  const assets = [
    image("00000000-0000-4000-8000-000000000001"), image("00000000-0000-4000-8000-000000000002"),
    { id: "00000000-0000-4000-8000-000000000003", name: "music.mp3", kind: "audio" as const, durationMs: 30_000 },
  ];
  const project = videoProjectSchema.parse({
    ...newProject("Обложка"), motionTemplateId: editorialV2Template, videoTemplateId: editorialV2Template,
    assets, music: { assetId: assets[2].id, gain: 0.25 },
    editorial: { ...newEditorialSettingsV2(), items: [
      item("00000000-0000-4000-8000-000000000004", "Лён", assets[1].id),
      item("00000000-0000-4000-8000-000000000005", "Дуб", assets[1].id),
    ] },
  });
  const restored = videoProjectSchema.parse(JSON.parse(JSON.stringify(project)));
  const plan = buildEditorialPlanV2(restored);
  assert.equal(restored.motionTemplateId, editorialV2Template);
  assert.equal(plan.audio.length, 1);
  assert.equal(plan.audio[0].role, "music");
  assert.equal(plan.audio[0].duration, plan.duration);
});

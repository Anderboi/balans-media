import assert from "node:assert/strict";
import test from "node:test";
import { buildEditorialPlan, buildEditorialPlanV2 } from "../src/lib/video/editorial-plan.ts";
import {
  disabledEditorialBranding, editorialBrandAligns, editorialBrandName, editorialTemplate, editorialV2Template,
  legacyEditorialBranding, newEditorialMedia, newEditorialSettings, newEditorialSettingsV2, newProject,
  videoProjectSchema, type EditorialSettings, type VideoAsset,
} from "../src/lib/video/model.ts";

const image = (id: string, name = "image.jpg"): VideoAsset => ({ id, name, kind: "image", durationMs: null });
const assets = [image("00000000-0000-4000-8000-000000000001"), image("00000000-0000-4000-8000-000000000002")];

function item(id: string, name: string, assetId: string) {
  return { id, name, description: "", media: { ...newEditorialMedia(2000), assetId } };
}

function v2Project(settings: EditorialSettings, names = ["Лён"]) {
  return videoProjectSchema.parse({
    ...newProject("Обложка"), motionTemplateId: editorialV2Template, videoTemplateId: editorialV2Template,
    assets,
    editorial: {
      ...settings,
      board: { ...settings.board, assetId: assets[0].id },
      items: names.map((name, index) => item(
        `00000000-0000-4000-8000-${String(index + 3).padStart(12, "0")}`,
        name,
        assets[1].id,
      )),
    },
  });
}

function v2WithBranding(branding: { enabled: boolean; name: string; align: "left" | "center" | "right"; divider: boolean }) {
  const settings = newEditorialSettingsV2();
  return v2Project({ ...settings, outro: { ...settings.outro, branding } });
}

test("new V2 projects start with branding disabled", () => {
  const settings = newEditorialSettingsV2();
  assert.deepEqual(settings.outro.branding, disabledEditorialBranding);
  assert.equal(editorialBrandName(settings.outro.branding), "");
  assert.equal("branding" in newEditorialSettings().outro, false);
});

test("v2 plan carries the disabled default and leaves no visible footer", () => {
  const plan = buildEditorialPlanV2(v2Project(newEditorialSettingsV2()));
  assert.deepEqual(plan.editorial?.branding, disabledEditorialBranding);
  assert.equal(editorialBrandName(plan.editorial?.branding), "");
});

test("legacy V2 projects without branding keep the previous BALANS footer", () => {
  const settings = newEditorialSettingsV2();
  const legacyOutro = { title: settings.outro.title, cta: settings.outro.cta, durationMs: settings.outro.durationMs };
  const project = v2Project({ ...settings, outro: legacyOutro });
  const restored = videoProjectSchema.parse(JSON.parse(JSON.stringify(project)));
  const plan = buildEditorialPlanV2(restored);
  assert.deepEqual(plan.editorial?.branding, legacyEditorialBranding);
  assert.equal(editorialBrandName(plan.editorial?.branding), "BALANS");
});

test("enabled branding keeps Cyrillic and Latin names without upper-casing", () => {
  const name = "21/11 студия дизайна Balans";
  const plan = buildEditorialPlanV2(v2WithBranding({ enabled: true, name, align: "center", divider: false }));
  assert.deepEqual(plan.editorial?.branding, { enabled: true, name, align: "center", divider: false });
  assert.equal(editorialBrandName(plan.editorial?.branding), name);
});

test("branding is hidden while disabled or when the name is blank", () => {
  assert.equal(editorialBrandName(undefined), "");
  assert.equal(editorialBrandName({ enabled: false, name: "BALANS", align: "left", divider: true }), "");
  assert.equal(editorialBrandName({ enabled: true, name: "   ", align: "left", divider: true }), "");
  assert.equal(editorialBrandName({ enabled: true, name: "  BALANS  ", align: "left", divider: true }), "BALANS");
});

test("all alignment values are accepted and persisted", () => {
  for (const align of editorialBrandAligns) {
    const plan = buildEditorialPlanV2(v2WithBranding({ enabled: true, name: "BALANS", align, divider: true }));
    assert.equal(plan.editorial?.branding?.align, align);
    assert.equal(plan.editorial?.branding?.divider, true);
  }
});

test("branding name is limited to 50 characters", () => {
  const max = v2WithBranding({ enabled: true, name: "а".repeat(50), align: "left", divider: false });
  assert.equal(max.editorial?.outro.branding?.name.length, 50);
  const tooLong = {
    ...max,
    editorial: { ...max.editorial, outro: { ...max.editorial?.outro, branding: { enabled: true, name: "а".repeat(51), align: "left", divider: false } } },
  };
  assert.equal(videoProjectSchema.safeParse(tooLong).success, false);
});

test("unknown alignment is rejected by the project schema", () => {
  const project = v2WithBranding({ enabled: true, name: "BALANS", align: "left", divider: false });
  const invalid = {
    ...project,
    editorial: {
      ...project.editorial,
      outro: { ...project.editorial?.outro, branding: { enabled: true, name: "BALANS", align: "justify", divider: false } },
    },
  };
  assert.equal(videoProjectSchema.safeParse(invalid).success, false);
});

test("material-editorial v1 ignores the optional branding settings", () => {
  const settings = newEditorialSettings();
  const project = videoProjectSchema.parse({
    ...newProject("Обложка"), motionTemplateId: editorialTemplate, videoTemplateId: editorialTemplate,
    assets, editorial: { ...settings, outro: { ...settings.outro, branding: legacyEditorialBranding } },
  });
  const plan = buildEditorialPlan(project);
  assert.equal(plan.editorial?.branding, undefined);
  assert.equal(plan.editorial?.variant, undefined);
});

test("branding survives a project JSON roundtrip for autosave and local drafts", () => {
  const project = v2WithBranding({ enabled: true, name: "Balans Media · студия", align: "right", divider: true });
  const restored = videoProjectSchema.parse(JSON.parse(JSON.stringify(project)));
  assert.deepEqual(restored.editorial?.outro.branding, project.editorial?.outro.branding);
  const plan = buildEditorialPlanV2(restored);
  assert.equal(plan.editorial?.branding?.name, "Balans Media · студия");
  assert.equal(plan.editorial?.branding?.align, "right");
  assert.equal(plan.editorial?.branding?.divider, true);
});

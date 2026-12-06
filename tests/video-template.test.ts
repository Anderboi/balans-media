import assert from "node:assert/strict";
import test from "node:test";
import { demoScene } from "../src/lib/video/scene-demo.ts";
import { buildEditPlan } from "../src/lib/video/edit-plan.ts";
import { newProject, videoProjectSchema } from "../src/lib/video/model.ts";
import { approvalBlockers, templateScenes, toDefinition, videoTemplateDefinition } from "../src/lib/video/video-template.ts";

test("template data omits example files, and a saved video holds a copy of the scene defaults", () => {
  const definition = videoTemplateDefinition.parse(toDefinition([demoScene("M01"), demoScene("S01")], true));
  assert.equal("assetId" in definition.scenes[0].scene.mediaSlots.main, false);
  assert.equal(templateScenes(definition, true)[0].mediaSlots.main.assetId, "palette");
  const project = videoProjectSchema.parse({ ...newProject("Ролик"), sceneProject: {
    templateId: "001f45ab-c78a-4134-ae94-5ae71bf05f84", version: 1, scenes: templateScenes(definition, false),
  } });
  definition.scenes[0].scene.textSlots.title = "Новая версия";
  assert.equal(project.sceneProject?.scenes[0].textSlots.title, "Светлый дуб");
  assert.equal(buildEditPlan(project).template.id, "universal-scene");
  assert(buildEditPlan(project).issues.some(({ level }) => level === "error"));
});

test("Draft components require experimental mode, and Archived components stay blocked", () => {
  const definition = toDefinition([demoScene("F01")], false);
  assert.deepEqual(approvalBlockers(definition, {}), ["Full Bleed · Draft", "Slow Zoom In · Draft"]);
  const approvals = { "layout:F01:v1": "Approved", "motion:zoom-in:v1": "Archived" } as const;
  assert.deepEqual(approvalBlockers({ ...definition, experimental: true }, approvals), ["Slow Zoom In · Archived"]);
});

test("F02 caption params survive a template definition and an independent video project", () => {
  const scene = demoScene("F02");
  const definition = videoTemplateDefinition.parse(toDefinition([scene], false));
  const stored = definition.scenes[0];
  assert.equal(stored.scene.layoutId, "F02");
  assert.deepEqual(stored.scene.layoutParams, { appearance: "gradient", alignment: "left", textColor: "light" });
  assert.equal("assetId" in stored.scene.mediaSlots.main, false);
  assert.deepEqual(approvalBlockers(definition, {}), ["Caption · Draft", "Slow Zoom In · Draft"]);
  const scenes = templateScenes(definition, false);
  assert.equal(scenes[0].mediaSlots.main.assetId, "unassigned");
  const project = videoProjectSchema.parse({ ...newProject("F02"), sceneProject: {
    templateId: "001f45ab-c78a-4134-ae94-5ae71bf05f84", version: 1, scenes,
  } });
  assert.equal(project.sceneProject?.scenes[0].layoutId, "F02");
  assert.deepEqual(project.sceneProject?.scenes[0].layoutParams, { appearance: "gradient", alignment: "left", textColor: "light" });
  assert.equal(buildEditPlan(project).template.id, "universal-scene");
  assert(buildEditPlan(project).issues.some(({ level }) => level === "error"));
});

test("malformed scene data is returned as a validation error", () => {
  const definition = { schemaVersion: 1, experimental: false, scenes: [{ scene: { mediaSlots: {} }, layoutVersion: 1, motionVersions: {} }] };
  assert.equal(videoTemplateDefinition.safeParse(definition).success, false);
});

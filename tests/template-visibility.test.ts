import assert from "node:assert/strict";
import test from "node:test";
import {
  activeTemplateCount, filterTemplateItems, isTemplateHidden, parseHiddenTemplates, serializeHiddenTemplates,
  templateChoiceItems, templateVisibilityStorageKey, toggleHiddenTemplate,
} from "../src/lib/video/template-visibility.ts";

const user = "11111111-1111-4111-8111-111111111111";
const workspace = "22222222-2222-4222-8222-222222222222";
const items = [
  { id: "clay-story", title: "Clay Story" },
  { id: "interior-showcase", title: "Interior Showcase" },
  { id: "my-template", title: "Мой шаблон" },
  { id: "archived-template", title: "Архивный", archived: true },
];

test("visibility storage defaults to visible and keys are scoped to user and workspace", () => {
  assert.deepEqual(parseHiddenTemplates(null), []);
  assert.deepEqual(parseHiddenTemplates(""), []);
  assert.deepEqual(parseHiddenTemplates("not json"), []);
  assert.equal(isTemplateHidden("clay-story", []), false);
  assert.notEqual(templateVisibilityStorageKey(user, workspace), templateVisibilityStorageKey(user, "other"));
  assert.notEqual(templateVisibilityStorageKey(user, workspace), templateVisibilityStorageKey("other-user", workspace));
  assert.match(templateVisibilityStorageKey(user, workspace), new RegExp(user));
  assert.match(templateVisibilityStorageKey(user, workspace), new RegExp(workspace));
});

test("hidden identifiers are sanitized, deduplicated and roundtrip", () => {
  const stored = serializeHiddenTemplates(["clay-story", "clay-story", "interior-showcase"]);
  assert.equal(stored, JSON.stringify(["clay-story", "interior-showcase"]));
  assert.deepEqual(parseHiddenTemplates(stored), ["clay-story", "interior-showcase"]);
  assert.deepEqual(parseHiddenTemplates(JSON.stringify({ hidden: ["clay-story", 1, "", null] })), ["clay-story"]);
  assert.deepEqual(parseHiddenTemplates(JSON.stringify({ unexpected: true })), []);
});

test("toggling hides and re-enables a template without touching others", () => {
  const hidden = toggleHiddenTemplate([], "clay-story");
  assert.deepEqual(hidden, ["clay-story"]);
  assert.equal(isTemplateHidden("clay-story", hidden), true);
  assert.equal(isTemplateHidden("interior-showcase", hidden), false);
  assert.deepEqual(toggleHiddenTemplate(hidden, "clay-story"), []);
  assert.deepEqual(toggleHiddenTemplate(["interior-showcase"], "clay-story"), ["clay-story", "interior-showcase"]);
});

test("active count excludes hidden and archived templates", () => {
  assert.equal(activeTemplateCount(items, []), 3);
  assert.equal(activeTemplateCount(items, ["clay-story"]), 2);
  assert.equal(activeTemplateCount(items, ["clay-story", "archived-template"]), 2);
  assert.equal(activeTemplateCount([], []), 0);
});

test("library filters show all, active and hidden templates", () => {
  assert.deepEqual(filterTemplateItems(items, ["clay-story"], "all").map(({ id }) => id),
    ["clay-story", "interior-showcase", "my-template", "archived-template"]);
  assert.deepEqual(filterTemplateItems(items, ["clay-story"], "active").map(({ id }) => id),
    ["interior-showcase", "my-template"]);
  assert.deepEqual(filterTemplateItems(items, ["clay-story"], "hidden").map(({ id }) => id), ["clay-story"]);
  assert.deepEqual(filterTemplateItems(items, ["archived-template"], "active").map(({ id }) => id),
    ["clay-story", "interior-showcase", "my-template"]);
});

test("template chooser excludes hidden templates but keeps the current one", () => {
  assert.deepEqual(templateChoiceItems(items, [], "clay-story").map(({ id }) => id),
    ["clay-story", "interior-showcase", "my-template", "archived-template"]);
  assert.deepEqual(templateChoiceItems(items, ["clay-story", "my-template"], "clay-story").map(({ id }) => id),
    ["clay-story", "interior-showcase", "archived-template"]);
  assert.deepEqual(templateChoiceItems(items, ["clay-story"], "interior-showcase").map(({ id }) => id),
    ["interior-showcase", "my-template", "archived-template"]);
});

test("templates added after the preference was saved remain visible", () => {
  const hidden = ["clay-story"];
  assert.equal(isTemplateHidden("new-template-after-update", hidden), false);
  assert.deepEqual(templateChoiceItems([{ id: "new-template-after-update" }], hidden, "new-template-after-update"),
    [{ id: "new-template-after-update" }]);
});

test("different users and workspaces do not share hidden state", () => {
  const first = JSON.parse(serializeHiddenTemplates(["clay-story"]));
  const second = JSON.parse(serializeHiddenTemplates([]));
  assert.deepEqual(first, ["clay-story"]);
  assert.deepEqual(second, []);
  assert.notEqual(templateVisibilityStorageKey(user, workspace), templateVisibilityStorageKey(user, undefined));
});

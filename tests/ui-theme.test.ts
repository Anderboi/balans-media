import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path: string) => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const reference = ".agents/skills/21-11-design-system/";
const tokens = JSON.parse(read(reference + "tokens.json"));
const app = read("src/app/globals.css");

test("цвета системной тёмной темы совпадают с эталоном 21·11", () => {
  const dark = app.split("@media (prefers-color-scheme: dark)")[1].split("}")[0];
  for (const [key, value] of Object.entries(tokens.theme.dark)) {
    assert.ok(dark.includes("--" + key + ": " + value + ";"), key);
  }
});

test("интерфейс подключает базовую палитру и адаптивную анимацию 21·11", () => {
  for (const file of ["globals.css", "motion.css"]) {
    assert.ok(app.includes('@import "../../' + reference + file + '";'));
  }
  assert.match(read(reference + "motion.css"), /prefers-reduced-motion: reduce/);
  assert.match(app, /--default-transition-duration: var\(--motion-fast\)/);
});

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import { parseTheme, themeKey, themeScript } from "../src/lib/theme.ts";

const read = (path: string) =>
  readFileSync(new URL("../" + path, import.meta.url), "utf8");
const reference = ".agents/skills/21-11-design-system/";
const tokens = JSON.parse(read(reference + "tokens.json"));
const app = read("src/app/globals.css");

test("цвета системной тёмной темы совпадают с эталоном 21·11", () => {
  const dark = app.match(
    /@media\s*\(\s*prefers-color-scheme\s*:\s*dark\s*\)\s*\{\s*:root:not\(\[data-theme\]\):not\(\.light\)\s*\{([^}]*)\}/,
  )?.[1];

  assert.ok(dark, "Блок системной тёмной темы не найден");

  const declarations = new Map(
    Array.from(
      dark.matchAll(/--([\w-]+)\s*:\s*([^;]+);/g),
      ([, key, value]) => [key, value.trim().toUpperCase()],
    ),
  );

  for (const [key, value] of Object.entries(tokens.theme.dark)) {
    assert.equal(
      declarations.get(key),
      String(value).trim().toUpperCase(),
      `Токен --${key} не соответствует дизайн-системе 21·11`,
    );
  }
});

test("интерфейс подключает базовую палитру и адаптивную анимацию 21·11", () => {
  for (const file of ["globals.css", "motion.css"]) {
    assert.ok(app.includes('@import "../../' + reference + file + '";'));
  }
  assert.match(
    read(reference + "motion.css"),
    /prefers-reduced-motion: reduce/,
  );
  assert.match(app, /--default-transition-duration: var\(--motion-fast\)/);
});

test("выбор до первого кадра совпадает с состоянием переключателя", () => {
  for (const value of ["light", "dark", "system", "unknown", null]) {
    const dataset: { theme?: string } = {};
    runInNewContext(themeScript, {
      document: { documentElement: { dataset } },
      localStorage: {
        getItem(key: string) {
          assert.equal(key, themeKey);
          return value;
        },
      },
    });
    assert.equal(dataset.theme ?? "system", parseTheme(value));
    assert.equal(
      dataset.theme,
      value === "light" || value === "dark" ? value : undefined,
    );
  }
});

test("запрет локального хранилища оставляет системную тему", () => {
  const dataset = {};
  runInNewContext(themeScript, {
    document: { documentElement: { dataset } },
    localStorage: {
      getItem() {
        throw new Error("Storage unavailable");
      },
    },
  });
  assert.deepEqual(dataset, {});
});

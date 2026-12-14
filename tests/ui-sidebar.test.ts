import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path: string) =>
  readFileSync(new URL("../" + path, import.meta.url), "utf8");

const css = read("src/app/globals.css");

test("Sidebar использует токены 21·11", () => {
  const aliases = {
    sidebar: "background",
    "sidebar-foreground": "foreground",
    "sidebar-primary": "primary",
    "sidebar-primary-foreground": "primary-foreground",
    "sidebar-accent": "accent",
    "sidebar-accent-foreground": "accent-foreground",
    "sidebar-border": "border",
    "sidebar-ring": "ring",
  };

  for (const [token, source] of Object.entries(aliases)) {
    const declarations = [
      ...css.matchAll(new RegExp(`--${token}\\s*:\\s*([^;]+);`, "g")),
    ];

    assert.equal(
      declarations.length,
      1,
      `Токен --${token} должен быть объявлен один раз`,
    );

    assert.equal(
      declarations[0]?.[1]?.trim(),
      `var(--${source})`,
      `Неверный источник --${token}`,
    );
  }
});

test("Studio сохраняет согласованные маршруты", () => {
  const source = read("src/lib/studio-navigation.ts");

  for (const href of [
    "/studio",
    "/studio?format=video",
    "/studio/templates",
    "/studio/motion-lab",
  ]) {
    assert.ok(source.includes(`"${href}"`), `Маршрут ${href} отсутствует`);
  }
});

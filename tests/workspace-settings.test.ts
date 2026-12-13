import test from "node:test";
import assert from "node:assert/strict";
import { accountLabel, backupSchema, defaults, offered, settingsSchema, studioPlatforms, zones } from "../src/lib/workspace-settings.ts";

test("Настройки скрывают новые варианты и сохраняют доступ к существующим", () => {
  const platforms = [{ key: "vk", label: "VK" }, { key: "dzen", label: "Дзен" }];
  const [vk, dzen] = studioPlatforms(platforms, settingsSchema.parse({
    ...defaults, channels: { vk: { account: " @studio ", enabled: true, hidden: ["video"] },
      dzen: { account: "", enabled: false, hidden: [] } },
  }));
  assert.equal(offered(vk, "video"), false);
  assert.equal(offered(vk, "post"), true);
  assert.equal(offered(dzen, "article"), false);
  assert.equal(accountLabel(vk), "VK · @studio");
  assert.equal(offered(platforms[0], "video"), true);
});

test("Копия настроек проверяет версию, поля и категории", () => {
  const backup = { version: 1, settings: defaults };
  assert.deepEqual(backupSchema.parse(JSON.parse(JSON.stringify(backup))), backup);
  assert.equal(backupSchema.safeParse({ ...backup, version: 2 }).success, false);
  for (const bad of [{ zone: "Unknown" }, { categories: ["Дом", " дом "] }, { categories: [" "] },
    { password: "unexpected" }, { channels: { vk: { enabled: true, hidden: ["bad"], account: "" } } }]) {
    assert.equal(backupSchema.safeParse({ ...backup, settings: { ...defaults, ...bad } }).success, false);
  }
});

test("Для каждого доступного часового пояса работает форматирование даты", () => {
  for (const timeZone of Object.keys(zones)) assert.ok(new Intl.DateTimeFormat("ru", { timeZone }).format(0));
});

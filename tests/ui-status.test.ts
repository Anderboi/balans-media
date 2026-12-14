import assert from "node:assert/strict";
import test from "node:test";
import {
  publicationStatusMeta, readinessStatusMeta, statusToneClass,
} from "../src/components/ui/status.ts";

test("готовность материала и состояние выпуска остаются разными группами", () => {
  assert.deepEqual(Object.keys(readinessStatusMeta), ["draft", "ready"]);
  assert.deepEqual(Object.keys(publicationStatusMeta), ["reserve", "scheduled", "published"]);
  const readinessKeys = new Set(Object.keys(readinessStatusMeta));
  assert.deepEqual(Object.keys(publicationStatusMeta).filter((key) => readinessKeys.has(key)), []);
});

test("подписи и тона статусов соответствуют дизайн-системе", () => {
  assert.deepEqual(readinessStatusMeta, {
    draft: { label: "Черновик", tone: "neutral" },
    ready: { label: "Готово", tone: "success" },
  });
  assert.deepEqual(publicationStatusMeta, {
    reserve: { label: "В резерве", tone: "neutral" },
    scheduled: { label: "В графике", tone: "info" },
    published: { label: "Опубликовано", tone: "success" },
  });
});

test("тона статусов используют только семантические токены", () => {
  assert.deepEqual(statusToneClass, {
    neutral: "bg-neutral-surface text-neutral-foreground",
    success: "bg-success-surface text-success-foreground",
    info: "bg-info-surface text-info-foreground",
  });
});

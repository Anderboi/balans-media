import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { defaultSchedule, parseScheduleTemplate, templateSchema } from "../src/lib/schedule-template.ts";
import { publicationMethodDefinitions } from "../src/lib/publication-methods.ts";

const migration = readFileSync(
  new URL("../supabase/migrations/20261210150000_atomic_publication_group.sql", import.meta.url),
  "utf8",
);
const integrationTest = readFileSync(
  new URL("../supabase/tests/atomic_publication_group.sql", import.meta.url),
  "utf8",
);

function sqlJsonBody(pattern: RegExp) {
  const match = migration.match(pattern);
  assert.ok(match, "SQL function body is missing");
  return match[1];
}

test("SQL default_schedule_template совпадает с TypeScript defaultSchedule", () => {
  const body = sqlJsonBody(
    /create function public\.default_schedule_template\(\)[\s\S]*?\$json\$([\s\S]*?)\$json\$/,
  );
  assert.deepEqual(JSON.parse(body), defaultSchedule);
  assert.equal(defaultSchedule.length, 14);
  assert.equal(defaultSchedule[0].id, "mon-video");
  assert.deepEqual(defaultSchedule[0].platforms, ["instagram", "vk"]);
  assert.equal(defaultSchedule[0].targets, undefined);
});

test("SQL publication_method_matches совпадает со справочником TypeScript", () => {
  const body = sqlJsonBody(
    /create function public\.publication_method_matches[\s\S]*?as \$\$([\s\S]*?)\$\$;/,
  );
  const clause = /when platform_key = '([^']+)' and method = '([^']+)' then material_format (?:= '([^']+)'|in \(([^)]+)\))/g;
  const sqlMethods = new Map<string, string[]>();
  let match: RegExpExecArray | null;
  while ((match = clause.exec(body))) {
    const [, platform, method, single, multiple] = match;
    const formats = single
      ? [single]
      : (multiple.match(/'([^']+)'/g) ?? []).map((value) => value.slice(1, -1));
    const key = `${platform}:${method}`;
    assert.equal(sqlMethods.has(key), false, `duplicate SQL method ${key}`);
    sqlMethods.set(key, formats.sort());
  }
  const expected = new Map(publicationMethodDefinitions.map((definition) => [
    `${definition.platformKey}:${definition.method}`,
    [...definition.formats].sort(),
  ]));
  assert.deepEqual([...sqlMethods.keys()].sort(), [...expected.keys()].sort());
  for (const [key, formats] of expected) {
    assert.deepEqual(sqlMethods.get(key), formats, key);
  }
});

test("parseScheduleTemplate: NULL и некорректный JSON дают стандартный шаблон, [] остаётся пустым", () => {
  assert.deepEqual(parseScheduleTemplate(null), defaultSchedule);
  assert.deepEqual(parseScheduleTemplate(undefined), defaultSchedule);
  assert.deepEqual(parseScheduleTemplate({}), defaultSchedule);
  assert.deepEqual(parseScheduleTemplate([{ id: "bad" }]), defaultSchedule);
  assert.equal(templateSchema.safeParse([{ id: "bad" }]).success, false);
  assert.deepEqual(parseScheduleTemplate([]), []);
  const custom = [{ ...defaultSchedule[0], time: "20:00" as const }];
  assert.deepEqual(parseScheduleTemplate(custom), custom);
});

test("PL/pgSQL CASE в условиях IF заключён в скобки", () => {
  assert.doesNotMatch(migration, /\bif\s+case\b/i);
  assert.doesNotMatch(migration, /\bor\s+case\b/i);
});

test("SQL-тест не пишет JSON-объект в schedule_template", () => {
  // The CHECK constraint allows only an array or SQL NULL.
  assert.doesNotMatch(integrationTest, /\bschedule_template\s*=\s*'\{/);
});

test("RPC использует стандартный шаблон, проверяет шаблон и различает unique-конфликты", () => {
  assert.match(migration, /when w\.schedule_template is null then public\.default_schedule_template\(\)/);
  assert.match(migration, /when public\.schedule_template_is_valid\(w\.schedule_template\) then w\.schedule_template/);
  assert.match(migration, /else public\.default_schedule_template\(\)/);
  assert.match(migration, /not \(payload \? 'target'\)/);
  assert.match(migration, /violated_constraint = constraint_name/);
  assert.match(migration, /message = 'active_method_conflict'/);
  assert.match(migration, /message = 'unique_conflict'/);
});

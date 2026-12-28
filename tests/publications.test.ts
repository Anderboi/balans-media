import assert from "node:assert/strict";
import test from "node:test";
import { dateInZone, httpsLinkSchema, isPastPublicationDate, publicationRequest, scheduledPublicationRequest, shiftDate, weekStart } from "../src/lib/publications.ts";
import { createItemSchema, saveItemSchema } from "../src/lib/studio.ts";

const id = "abf842e5-b835-44a7-b3d1-c146e2b37b30";
const itemId = "95a95e3c-7eff-4814-9de2-56378f5ac541";

test("готовая карусель и видео используют HTTPS-ссылку на источник", () => {
  const fields = { id, title: "Свет", packageId: null, ideaId: null };
  for (const format of ["carousel", "video"]) {
    assert.equal(createItemSchema.safeParse({ ...fields, format, sourceUrl: "https://example.org/media" }).success, true);
    assert.equal(createItemSchema.safeParse({ ...fields, format }).success, format === "video");
  }
  for (const unsafe of ["javascript:alert(1)", "https:example.org", "https://a:b@example.org", "https://test. org", "/relative"]) {
    assert.equal(httpsLinkSchema.safeParse(unsafe).success, false);
  }
  const edit = { id, title: "Свет", revision: 0, status: "ready", format: "carousel", slides: null };
  assert.equal(saveItemSchema.safeParse({ ...edit, sourceUrl: "https://example.org/deck" }).success, true);
  assert.equal(saveItemSchema.safeParse(edit).success, false);
  assert.equal(saveItemSchema.safeParse({ ...edit, status: "draft" }).success, true);
});

test("у выпуска есть независимый план и фактическая дата со ссылкой", () => {
  const key = { id, itemId, platformKey: "telegram", revision: null };
  assert.equal(publicationRequest.safeParse({ ...key, kind: "plan", date: null }).success, true);
  assert.equal(publicationRequest.safeParse({ ...key, kind: "plan", date: "2026-02-29" }).success, false);
  assert.equal(publicationRequest.safeParse({ ...key, kind: "plan", date: "2026-12-06" }).success, true);
  for (const url of [undefined, null, "", "  "]) {
    const result = publicationRequest.parse({ ...key, kind: "publish", date: "2026-12-04", url });
    assert.ok(result.kind === "publish" && result.url === null);
  }
  assert.equal(publicationRequest.safeParse({ ...key, kind: "publish", date: "2026-12-04", url: "http://test.ru" }).success, false);
  assert.equal(publicationRequest.safeParse({
    ...key, kind: "publish", date: "2026-12-04", url: "https://t.me/example/12",
  }).success, true);
});

test("отметка блока сохраняет выбор площадок с необязательными ссылками", () => {
  const input = { itemId, planned: "2026-12-14", slot: "mon-video", date: "2026-12-13" };
  const releases = [id, itemId, "11111111-1111-4111-8111-111111111111"].map((id) => ({ id, revision: 0 }));
  const parsed = scheduledPublicationRequest.parse({ ...input, releases });
  assert.deepEqual(parsed.releases.map((row) => row.url), [null, null, null]);
  assert.ok(scheduledPublicationRequest.safeParse({ ...input, releases: [{ ...releases[0], url: "https://example.org" }] }).success);
  for (const rows of [[], [releases[0], releases[0]], [{ ...releases[0], url: "invalid" }], [{ id, revision: -1 }]]) {
    assert.equal(scheduledPublicationRequest.safeParse({ ...input, releases: rows }).success, false);
  }
});

test("график считает дни в часовом поясе рабочей области и недели с понедельника", () => {
  const now = new Date("2026-12-06T21:30:00Z");
  assert.equal(dateInZone("Europe/Moscow", now), "2026-12-07");
  assert.equal(dateInZone("UTC", now), "2026-12-06");
  assert.equal(isPastPublicationDate("2026-12-06", dateInZone("Europe/Moscow", now)), true);
  assert.equal(isPastPublicationDate("2026-12-06", dateInZone("UTC", now)), false);
  assert.equal(isPastPublicationDate(null, dateInZone("Europe/Moscow", now)), false);
  assert.equal(weekStart("2026-12-06"), "2026-11-30");
  assert.equal(weekStart("2026-12-07"), "2026-12-07");
  assert.equal(shiftDate("2026-12-31", 1), "2027-01-01");
  assert.equal(shiftDate("9999-12-31", 1), "9999-12-31");
});

import assert from "node:assert/strict";
import test from "node:test";
import { archiveCorrection, archiveCopy, archiveFilters, archiveHref, archiveRequest, groupArchive, type ArchiveRow } from "../src/lib/archive.ts";

test("Поисковые слова, границы дат и фильтры сохраняются при смене страницы", () => {
  const filters = archiveFilters({ q: "  ТЁПЛЫЙ  #свет  ", platform: "vk", format: "post",
    from: "2026-11-01", to: "2026-12-02", link: "no" });
  const params = Object.fromEntries(new URL(archiveHref(filters, 2), "https://example.test").searchParams);
  assert.deepEqual(archiveRequest(archiveFilters(params)), { terms: ["теплый", "#свет"], channel: "vk",
    kind: "post", since_day: "2026-11-01", until_day: "2026-12-02", link_filter: "no", page_index: 1 });
});

test("Некорректные параметры не ломают архив", () => {
  assert.deepEqual(archiveFilters({ from: "2026-02-30", format: "__proto__", page: "-1", q: ["abc"], link: "1",
    platform: "unknown key" }), archiveFilters({}));
});

test("Одинаковые названия разделяются по ID, повторные выпуски остаются в истории", () => {
  function row(id: string, item_id: string, matched: boolean): ArchiveRow {
    return { id, item_id, matched, platform_key: "vk", revision: 0, published_url: null, scheduled_on: null,
      status: "published", published_on: "2026-12-01", material: { title: "Кухня", format: "post" },
      platform: { label: "VK" }, excerpt: "", needsSource: false };
  }
  const groups = groupArchive([row("1","a",false), row("2","a",true), row("3","b",true)]);
  assert.equal(groups.length, 2);
  assert.equal(groups[0].history.length, 2);
  assert.equal(groups[0].matches[0].id, "2");
});

test("Исправление допускает только дату и необязательную HTTPS-ссылку", () => {
  const fact = { id: crypto.randomUUID(), revision: 0, date: "2026-12-01", url: null };
  assert.ok(archiveCorrection.safeParse(fact).success);
  for (const patch of [{ date: "2026-02-30" }, { status: "reserve" }, { url: "http://example.com" }, { revision: -1 }]) {
    assert.equal(archiveCorrection.safeParse({ ...fact, ...patch }).success, false);
  }
});

test("Черновик можно создать без площадок, с одной площадкой или с HTTPS-ссылкой", () => {
  const copy = { source: crypto.randomUUID(), title: " Копия ", platforms: [], carouselUrl: null };
  assert.equal(archiveCopy.parse(copy).title, "Копия");
  assert.ok(archiveCopy.safeParse({ ...copy, platforms: ["vk"], carouselUrl: "https://example.org/a" }).success);
  for (const patch of [{ title: " " }, { platforms: ["vk", "vk"] }, { carouselUrl: "javascript:alert(1)" }, { status: "published" }]) {
    assert.equal(archiveCopy.safeParse({ ...copy, ...patch }).success, false);
  }
});

import assert from "node:assert/strict";
import test from "node:test";
import { draftPrefix, draftPreview, forgetBackup, readBackups } from "../src/lib/studio-drafts.ts";

function memory() {
  const values = new Map<string, string>();
  return {
    get length() { return values.size; },
    key: (index: number) => [...values.keys()][index] ?? null,
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
    removeItem: (key: string) => { values.delete(key); },
    clear: () => values.clear(),
  };
}
const prefix = draftPrefix("author", "item", "vk");
const server = { text: "saved", hashtags: "" };
const data = (time: number, text = "draft") => JSON.stringify({ time, revision: 3, value: { text, hashtags: "" } });

test("recovery isolates authors, materials and platforms, ignores confirmed copies", () => {
  const store = memory();
  for (const other of [draftPrefix("other", "item", "vk"), draftPrefix("author", "two", "vk"),
    draftPrefix("author", "item", "instagram")]) store.setItem(other + "a", data(1));
  store.setItem(prefix + "a", data(2));
  store.setItem(prefix + "b", data(3, "saved"));
  store.setItem(prefix + "c", data(4));
  assert.deepEqual(readBackups(store, prefix, server).map((copy) => copy.time), [4, 2]);
});

test("restoring a snapshot never deletes another tab's later edit", () => {
  const store = memory();
  store.setItem(prefix + "a", data(1));
  const [copy] = readBackups(store, prefix, server);
  store.setItem(copy.key, data(2));
  forgetBackup(store, copy);
  assert.equal(store.getItem(copy.key), data(2));
  forgetBackup(store, readBackups(store, prefix, server)[0]);
  assert.equal(store.length, 0);
});

test("draft previews include hashtags, formatted article text and slide names", () => {
  assert.equal(draftPreview({ text: "Пост", hashtags: "#тег" }), "Пост\n#тег");
  assert.equal(draftPreview({ title: "Статья", document: { type: "doc", content: [
    { type: "paragraph", content: [{ text: "Один " }, { text: "два" }] }, { type: "paragraph", content: [{ text: "Три" }] },
  ] } }), "Статья\nОдин два\nТри");
  assert.equal(draftPreview({ slides: [{ fileName: "01.jpg" }] }), "01.jpg");
});

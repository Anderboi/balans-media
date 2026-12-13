import test from "node:test";
import assert from "node:assert/strict";
import { filterIdeas, ideaCategories, tagsIn, toggleTag } from "../src/lib/idea-board.ts";
import { changeStoredIdea, importIdeasSchema, prependIdea, readIdeas } from "../src/lib/ideas.ts";

const image = crypto.randomUUID();
const old = prependIdea(null, { title: "Свет", note: "Тёплый свет #Мой_дом" }, crypto.randomUUID(), new Date());
const raw = prependIdea(old, { title: "Кухня", note: "лампа", favorite: true, mediaIds: [image] }, crypto.randomUUID(), new Date());
const ideas = readIdeas(raw);

test("Старые категории объединяются с настройками и удаляются повторным нажатием", () => {
  assert.deepEqual(ideaCategories(ideas, ["Мой дом"]), [["#мой_дом", "Мой дом"]]);
  assert.equal(toggleTag(ideas[1].note, "Мой дом"), "Тёплый свет");
  assert.equal(toggleTag("", "Свет и тень"), "#Свет_и_тень");
  assert.equal(tagsIn("https://example.org/#ref").size, 0);
});

test("Поиск учитывает имя, текст, регистр, ё и несколько фильтров", () => {
  assert.deepEqual(filterIdeas(ideas, "дом ТЕПЛЫЙ", "#мой_дом", false, false), [ideas[1]]);
  assert.deepEqual(filterIdeas(ideas, "кух лам", "none", true, true), [ideas[0]]);
  assert.deepEqual(filterIdeas(ideas, "", "#мой_дом", true, false), []);
});

test("Избранное не меняет файлы, при конфликте локальная запись защищена", () => {
  const [idea] = ideas;
  const updated = changeStoredIdea(raw, idea, { title: idea.title, note: idea.note, favorite: false });
  assert.deepEqual(readIdeas(updated)[0].mediaIds, [image]);
  assert.throws(() => changeStoredIdea(updated, idea, null), /другой вкладке/);
});

test("Импорт сохраняет ID, отклоняет дубликаты и превышение лимита, отбрасывает данные файлов", () => {
  assert.deepEqual(importIdeasSchema.parse([{ ...ideas[0], file: "file-data" }]), [ideas[0]]);
  for (const mediaIds of [[image, image], ["invalid"], Array.from({ length: 9 }, () => crypto.randomUUID())]) {
    assert.equal(importIdeasSchema.safeParse([{ ...ideas[0], mediaIds }]).success, false);
  }
});

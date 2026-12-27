import type { Idea } from "./ideas.ts";

export const referenceLimit = 8;
export const guestMedia = "local-ideas";

export function categoryTag(name: string) {
  return "#" + name.trim().replace(/^#+/, "").replace(/\s+/g, "_");
}

const normalize = (value: string) => value.toLowerCase().replaceAll("ё", "е");
export const tagKey = (name: string) => normalize(categoryTag(name));

export function tagsIn(note: string) {
  const tags = new Map<string, string>();
  for (const word of note.split(/\s+/)) {
    if (!word.startsWith("#")) continue;
    const value = word.replace(/[.,!?;:]+$/, "");
    if (value.length > 1) tags.set(tagKey(value), value.slice(1).replaceAll("_", " "));
  }
  return tags;
}

// Categories are already shown above the title. Keep hashtags that are part of a sentence.
export function ideaExcerpt(note: string) {
  const words = note.trim().split(/\s+/);
  while (words.length && /^#[^\s#]+$/.test(words[words.length - 1])) words.pop();
  return words.join(" ");
}

export function toggleTag(note: string, name: string) {
  const key = tagKey(name);
  if (!tagsIn(note).has(key)) return [note, categoryTag(name)].filter(Boolean).join(" ");
  return note.replace(/(^|\s)#[^\s]+/gu, (word) =>
    tagKey(word.trim().replace(/[.,!?;:]+$/, "")) === key ? word.replace(/#[^\s]+/, "") : word).trim();
}

export function ideaCategories(ideas: Idea[], configured: string[]) {
  const labels = new Map<string, string>();
  for (const idea of ideas) for (const [key, label] of tagsIn(idea.note)) labels.set(key, label);
  for (const name of configured) labels.set(tagKey(name), name);
  return [...labels].sort((a, b) => a[1].localeCompare(b[1], "ru"));
}

export type IdeaSort = "newest" | "oldest" | "title";
export type IdeaStage = "all" | "unlinked" | "linked";

export function sortIdeas(ideas: Idea[], order: IdeaSort) {
  return [...ideas].sort((first, second) => {
    const newest = second.createdAt.localeCompare(first.createdAt) || second.id.localeCompare(first.id);
    if (order === "title") return first.title.localeCompare(second.title, "ru", { numeric: true }) || newest;
    return order === "oldest" ? -newest : newest;
  });
}

export function filterIdeas(ideas: Idea[], search: string, category: string, favorites: boolean, visual: boolean, stage: IdeaStage = "all") {
  const terms = normalize(search).trim().split(/\s+/);
  return ideas.filter((idea) => {
    if (favorites && !idea.favorite || visual && !idea.mediaIds?.length) return false;
    const linked = Boolean(idea.materials?.length);
    if (stage === "linked" && !linked || stage === "unlinked" && linked) return false;
    const tags = tagsIn(idea.note);
    if (category === "none" ? tags.size > 0 : category && !tags.has(category)) return false;
    const text = normalize([idea.title, idea.note, ...tags.values()].join(" "));
    return terms.every((term) => text.includes(term));
  });
}

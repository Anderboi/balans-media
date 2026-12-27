import type { StudioItemSummary } from "./studio.ts";
import { referenceLimit } from "./idea-board.ts";
import { z } from "zod";

export const ideaFormSchema = z.object({
  title: z.string().trim().min(1, "Введите название идеи.").max(160, "Максимум 160 символов."),
  favorite: z.boolean().optional(),
  mediaIds: z.array(z.uuid()).max(referenceLimit).refine((ids) => new Set(ids).size === ids.length).optional(),
  note: z.string().trim().max(5000, "Максимум 5000 символов."),
});

const ideaSchema = ideaFormSchema.extend({
  id: z.uuid(),
  createdAt: z.iso.datetime(),
});

const ideasSchema = z.array(ideaSchema);
export const importBatchSize = 25;
export const importIdeasSchema = ideasSchema.min(1).max(importBatchSize);

export type Idea = z.infer<typeof ideaSchema> & {
  revision?: number;
  materials?: Pick<StudioItemSummary, "id" | "title" | "format">[];
};
export type IdeaInput = z.input<typeof ideaFormSchema>;

export function readIdeas(raw: string | null): Idea[] {
  return raw === null ? [] : ideasSchema.parse(JSON.parse(raw));
}

export function prependIdea(raw: string | null, input: IdeaInput, id: string, now: Date): string {
  const idea = ideaSchema.parse({ ...input, id, createdAt: now.toISOString() });
  return JSON.stringify([idea, ...readIdeas(raw)]);
}

export function changeStoredIdea(raw: string | null, previous: Idea, input: IdeaInput | null): string {
  const ideas = readIdeas(raw);
  const current = ideas.find(({ id }) => id === previous.id);
  if (!current && input === null) return JSON.stringify(ideas);
  if (!current || current.title !== previous.title || current.note !== previous.note ||
    Boolean(current.favorite) !== Boolean(previous.favorite) ||
    JSON.stringify(current.mediaIds ?? []) !== JSON.stringify(previous.mediaIds ?? [])) {
    throw new Error("Идея изменилась в другой вкладке. Откройте её заново.");
  }
  if (input === null) return JSON.stringify(ideas.filter(({ id }) => id !== current.id));
  const edited = ideaFormSchema.parse(input);
  return JSON.stringify(ideas.map((idea) => idea.id === current.id ? { ...idea, ...edited } : idea));
}

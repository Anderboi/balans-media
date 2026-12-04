import { z } from "zod";

export const ideaFormSchema = z.object({
  title: z.string().trim().min(1, "Введите название идеи.").max(160, "Максимум 160 символов."),
  note: z.string().trim().max(5000, "Максимум 5000 символов."),
});

const ideaSchema = ideaFormSchema.extend({
  id: z.uuid(),
  createdAt: z.iso.datetime(),
});

const ideasSchema = z.array(ideaSchema);
export const importBatchSize = 25;
export const importIdeasSchema = ideasSchema.min(1).max(importBatchSize);

export type Idea = z.infer<typeof ideaSchema>;
export type IdeaInput = z.input<typeof ideaFormSchema>;

export function readIdeas(raw: string | null): Idea[] {
  return raw === null ? [] : ideasSchema.parse(JSON.parse(raw));
}

export function prependIdea(raw: string | null, input: IdeaInput, id: string, now: Date): string {
  const idea = ideaSchema.parse({ ...input, id, createdAt: now.toISOString() });
  return JSON.stringify([idea, ...readIdeas(raw)]);
}

"use server";

import { z } from "zod";
import { ideaFormSchema, importIdeasSchema } from "@/lib/ideas";
import { insertCloudIdeas } from "@/lib/supabase/ideas";
import { clientFor } from "@/lib/supabase/server";

const sessionMissing = "Сеанс изменился. Обновите страницу и войдите снова.";
const saveFailed = "Не удалось сохранить идеи в Supabase. Попробуйте ещё раз.";

export async function createCloudIdea(userId: string, id: string, input: unknown) {
  const idea = ideaFormSchema.safeParse(input);
  if (!idea.success || !z.uuid().safeParse(id).success) return { error: "Проверьте данные идеи." };
  const supabase = await clientFor(userId);
  if (!supabase) return { error: sessionMissing };

  try {
    await insertCloudIdeas(supabase, userId, [{ ...idea.data, id, createdAt: new Date().toISOString() }]);
    return { error: null };
  } catch {
    return { error: saveFailed };
  }
}

export async function importCloudIdeas(userId: string, input: unknown) {
  const batch = importIdeasSchema.safeParse(input);
  if (!batch.success) return { error: "Не удалось прочитать идеи для импорта.", inserted: 0 };
  const supabase = await clientFor(userId);
  if (!supabase) return { error: sessionMissing, inserted: 0 };

  try {
    const inserted = await insertCloudIdeas(supabase, userId, batch.data);
    return { error: null, inserted };
  } catch {
    return { error: saveFailed, inserted: 0 };
  }
}

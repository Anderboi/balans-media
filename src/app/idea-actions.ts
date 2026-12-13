"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { ideaFormSchema, importIdeasSchema } from "@/lib/ideas";
import { findWorkspace, insertCloudIdeas } from "@/lib/supabase/ideas";
import { clientFor } from "@/lib/supabase/server";

const sessionMissing = "Сеанс изменился. Обновите страницу и войдите снова.";
const saveFailed = "Не удалось сохранить идеи в Supabase. Попробуйте ещё раз.";
const ideaVersion = z.object({ id: z.uuid(), revision: z.number().int().min(0).max(2_147_483_646) });
const changeIdeaSchema = z.discriminatedUnion("kind", [
  ideaFormSchema.extend({ ...ideaVersion.shape, kind: z.literal("edit") }),
  ideaVersion.extend({ kind: z.literal("favorite"), favorite: z.boolean() }),
  ideaVersion.extend({ kind: z.literal("delete"), confirmed: z.literal(true) }),
]);

export async function changeCloudIdea(userId: string, input: unknown) {
  const parsed = changeIdeaSchema.safeParse(input);
  if (!parsed.success) return { error: "Проверьте данные идеи." };
  const supabase = await clientFor(userId);
  if (!supabase) return { error: sessionMissing };
  const request = parsed.data;
  try {
    const workspaceId = await findWorkspace(supabase, userId);
    if (!workspaceId) return { error: sessionMissing };
    const fields = request.kind === "delete"
      ? { title: "Удалённая идея", note: "", deleted_at: new Date().toISOString(), favorite: false, media_ids: [] }
      : request.kind === "favorite" ? { favorite: request.favorite }
      : { title: request.title, note: request.note,
          ...(request.mediaIds !== undefined ? { media_ids: request.mediaIds } : {}) };
    const { data, error } = await supabase.from("ideas").update({ ...fields, revision: request.revision + 1 })
      .eq("workspace_id", workspaceId).eq("id", request.id).eq("revision", request.revision)
      .is("deleted_at", null).select("id").maybeSingle();
    if (error) return { error: error.code === "PGRST204" ? "Примените миграцию раздела «Идеи»." : saveFailed };
    if (!data) {
      const current = await supabase.from("ideas").select("title,note,deleted_at,favorite,media_ids")
        .eq("workspace_id", workspaceId).eq("id", request.id).maybeSingle();
      if (current.error) return { error: saveFailed };
      const alreadySaved = request.kind === "delete" ? Boolean(current.data?.deleted_at)
        : current.data && !current.data.deleted_at && (request.kind === "favorite" ? current.data.favorite === request.favorite
          : current.data.title === request.title && current.data.note === request.note &&
            (request.mediaIds === undefined || JSON.stringify(current.data.media_ids) === JSON.stringify(request.mediaIds)));
      if (!alreadySaved) return { error: "Идея изменилась в другой вкладке. Обновите страницу." };
    }
    revalidatePath("/ideas");
    if (request.kind !== "favorite") {
      revalidatePath("/");
      revalidatePath("/studio");
      revalidatePath("/studio/[id]", "page");
    }
    return { error: null };
  } catch {
    return { error: saveFailed };
  }
}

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

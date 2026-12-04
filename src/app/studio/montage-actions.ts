"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { findWorkspace } from "@/lib/supabase/ideas";
import { clientFor } from "@/lib/supabase/server";
import { buildEditPlan } from "@/lib/video/edit-plan";
import { assetPathSchema, montageSchema, videoProjectSchema } from "@/lib/video/model";

const inputSchema = z.object({
  id: z.uuid(), revision: z.number().int().min(0).max(2_147_483_646), project: videoProjectSchema,
  outputPath: assetPathSchema.optional(),
});

export async function saveMontage(userId: string, input: unknown): Promise<{ revision: number } | { error: string }> {
  const result = inputSchema.safeParse(input);
  if (!result.success) return { error: "Проверьте настройки монтажа и размер проекта." };
  const client = await clientFor(userId);
  if (!client) return { error: "Сеанс завершён. Войдите снова." };
  const { id, revision, project, outputPath } = result.data;

  try {
    const workspace = await findWorkspace(client, userId);
    if (!workspace) return { error: "Видеоматериал недоступен." };
    const query = () => client.from("content_items").select("video_montage")
      .eq("workspace_id", workspace).eq("id", id).eq("format", "video").eq("revision", revision);
    const existing = await query().maybeSingle<{ video_montage: unknown }>();
    if (existing.error) return { error: "Не удалось прочитать настройки видео." };
    if (!existing.data) return { error: "Видео изменилось в другой вкладке. Обновите страницу." };

    const previous = montageSchema.safeParse(existing.data.video_montage);
    const editPlan = outputPath ? buildEditPlan(project) : null;
    if (editPlan?.issues.some((issue) => issue.level === "error")) return { error: "В плане остались ошибки." };
    const output = outputPath ? { path: outputPath, project, editPlan } : previous.data?.output;
    const updated = await client.from("content_items").update({
      video_montage: { project, ...(output ? { output } : {}) },
      ...(outputPath ? { status: "ready" } : {}), revision: revision + 1, updated_at: new Date().toISOString(),
    }).eq("workspace_id", workspace).eq("id", id).eq("format", "video").eq("revision", revision)
      .select("revision").maybeSingle<{ revision: number }>();
    if (updated.error) return { error: "Не удалось сохранить монтаж." };
    if (!updated.data) return { error: "Видео изменилось в другой вкладке. Обновите страницу." };
    revalidatePath("/");
    revalidatePath("/studio");
    revalidatePath(`/studio/${id}`);
    return updated.data;
  } catch {
    return { error: "Не удалось сохранить монтаж." };
  }
}

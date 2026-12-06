"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { ensureWorkspace } from "@/lib/supabase/ideas";
import { clientFor } from "@/lib/supabase/server";
import { readMotionApprovals, readVideoTemplate } from "@/lib/supabase/video-templates";
import { newProject } from "@/lib/video/model";
import { layouts, motions, statuses } from "@/lib/video/scene-registry";
import { approvalBlockers, templateScenes, videoTemplateDefinition } from "@/lib/video/video-template";

const unavailable = "Не удалось выполнить операцию. Проверьте подключение и повторите.";
const identity = z.object({ id: z.uuid(), version: z.int().positive().max(2_147_483_646) });
const saveSchema = z.object({
  id: z.uuid(), version: identity.shape.version.optional(), title: z.string().trim().min(1).max(160), definition: videoTemplateDefinition,
});

async function session(userId: string) {
  const client = await clientFor(userId);
  if (!client) throw new Error("Сеанс завершён.");
  return { client, workspace: await ensureWorkspace(client, userId) };
}

export async function saveVideoTemplate(userId: string, input: unknown): Promise<{ id: string; version: number } | { error: string }> {
  const parsed = saveSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Проверьте параметры шаблона." };
  const { id, version, title, definition } = parsed.data;
  try {
    const { workspace, client } = await session(userId);
    const blockers = approvalBlockers(definition, await readMotionApprovals(client, workspace));
    if (blockers.length) return { error: "Недоступные компоненты — " + blockers.join(", ") };
    const table = client.from("video_templates");
    const result = await (version
      ? table.update({ title, definition, version: version + 1 }).eq("workspace_id", workspace).eq("id", id).eq("version", version).eq("archived", false)
      : table.insert({ id, workspace_id: workspace, title, definition })).select("id,version").maybeSingle();
    if (result.error) return { error: unavailable };
    if (!result.data) return { error: "Шаблон изменился в другой вкладке. Откройте свежую версию." };
    revalidatePath("/studio/templates");
    return result.data;
  } catch { return { error: unavailable }; }
}

export async function archiveVideoTemplate(userId: string, input: unknown) {
  const parsed = identity.safeParse(input);
  if (!parsed.success) return { error: "Шаблон недоступен." };
  try {
    const { workspace, client } = await session(userId);
    const { id, version } = parsed.data;
    const { error, data } = await client.from("video_templates").update({ archived: true, version: version + 1 })
      .eq("workspace_id", workspace).eq("id", id).eq("version", version).eq("archived", false).select("id").maybeSingle();
    if (error || !data) return { error: "Шаблон недоступен или уже изменился." };
    revalidatePath("/studio/templates");
    return { id };
  } catch { return { error: unavailable }; }
}

export async function createVideoFromTemplate(userId: string, input: unknown) {
  const parsed = identity.extend({ itemId: z.uuid() }).safeParse(input);
  if (!parsed.success) return { error: "Шаблон недоступен." };
  try {
    const { workspace, client } = await session(userId);
    const { id, version, itemId } = parsed.data;
    const template = await readVideoTemplate(client, workspace, id);
    if (!template || template.archived || template.version !== version) return { error: "Шаблон изменился. Обновите библиотеку." };
    const blockers = approvalBlockers(template.definition, await readMotionApprovals(client, workspace));
    if (blockers.length) return { error: "Недоступные компоненты — " + blockers.join(", ") };
    const project = { ...newProject(template.title), sceneProject: {
      templateId: id, version, scenes: templateScenes(template.definition, false),
    } };
    const { error } = await client.from("content_items").upsert({
      workspace_id: workspace, id: itemId, format: "video", title: template.title, video_montage: { project },
    }, { onConflict: "workspace_id,id", ignoreDuplicates: true });
    if (error) return { error: unavailable };
    revalidatePath("/studio");
    return { id: itemId };
  } catch { return { error: unavailable }; }
}

const validKeys = [
  ...Object.entries(layouts).map(([id, entry]) => `layout:${id}:v${entry.version}`),
  ...Object.entries(motions).map(([id, entry]) => `motion:${id}:v${entry.version}`),
];
export async function saveMotionApproval(userId: string, key: string, next: unknown) {
  const status = z.enum(statuses).safeParse(next);
  if (!status.success || !validKeys.includes(key)) return { error: "Компонент недоступен." };
  try {
    const { workspace, client } = await session(userId);
    const table = client.from("motion_component_approvals");
    const inserted = await table.upsert({ workspace_id: workspace, component_key: key, status: status.data },
      { onConflict: "workspace_id,component_key", ignoreDuplicates: true }).select("component_key");
    if (inserted.error) return { error: unavailable };
    if (!inserted.data.length) {
      const updated = await table.update({ status: status.data }).eq("workspace_id", workspace).eq("component_key", key);
      if (updated.error) return { error: unavailable };
    }
    revalidatePath("/studio/templates");
    revalidatePath("/studio/motion-lab");
    return { status: status.data };
  } catch { return { error: unavailable }; }
}

import type { SupabaseClient } from "@supabase/supabase-js";
import { approvalMapSchema, templateRecordSchema } from "../video/video-template";

export async function listVideoTemplates(client: SupabaseClient, workspace: string) {
  const { data, error } = await client.from("video_templates").select("id,title,version,archived,definition")
    .eq("workspace_id", workspace).order("title");
  if (error) throw error;
  return templateRecordSchema.array().parse(data);
}

export async function readVideoTemplate(client: SupabaseClient, workspace: string, id: string) {
  const { data, error } = await client.from("video_templates").select("id,title,version,archived,definition")
    .eq("workspace_id", workspace).eq("id", id).maybeSingle();
  if (error) throw error;
  return data ? templateRecordSchema.parse(data) : null;
}

export async function readMotionApprovals(client: SupabaseClient, workspace: string) {
  const { data, error } = await client.from("motion_component_approvals").select("component_key,status").eq("workspace_id", workspace);
  if (error) throw error;
  return approvalMapSchema.parse(Object.fromEntries(data.map((row) => [row.component_key, row.status])));
}

import "server-only";

import { carouselDocumentSchema, type Platform, type StudioItem, type StudioItemSummary, type StudioPackage, type StudioVariant } from "@/lib/studio";
import { publicationProgress, type StudioRelease } from "@/lib/studio-library";
import type { createSupabase } from "./server";

type Client = NonNullable<Awaited<ReturnType<typeof createSupabase>>>;
const fields = "id,title,format,status,package_id,revision";

async function listById<Row extends { id: string }>(
  supabase: Client, table: "content_items" | "content_packages", columns: string, workspaceId: string,
) {
  const rows: Row[] = [];
  let after: string | undefined;
  for (;;) {
    const query = supabase.from(table).select(columns).eq("workspace_id", workspaceId).order("id").limit(250);
    if (after) query.gt("id", after);
    const { data, error } = await query.returns<Row[]>();
    if (error) throw error;
    const last = data.at(-1);
    if (!last) return rows;
    rows.push(...data);
    after = last.id;
  }
}

export function listPackages(supabase: Client, workspaceId: string) {
  return listById<StudioPackage>(supabase, "content_packages", "id,title,folder_name", workspaceId);
}

export async function listMaterials(supabase: Client, workspaceId: string) {
  const read = (extra: string) => listById<StudioItemSummary & { updated_at: string; releases: StudioRelease[] }>(
    supabase, "content_items", fields + ",updated_at,releases:publications!publications_material_fk(" +
      "status,published_on,scheduled_on,scheduled_time," + extra + "platform_key,publication_method,platform:platforms(label))", workspaceId,
  );
  const rows = await read("platform_deferred,").catch(error => {
    if (error?.code === "42703" && error.message.includes("platform_deferred")) return read("");
    throw error;
  });
  return rows.map(({ releases, ...item }) => ({ ...item, ...publicationProgress(releases) }));
}

export async function listRecentDrafts(supabase: Client, workspaceId: string) {
  const { data, error } = await supabase.from("content_items").select(fields)
    .eq("workspace_id", workspaceId).eq("status", "draft")
    .order("updated_at", { ascending: false }).order("id", { ascending: false })
    .limit(3).returns<StudioItemSummary[]>();
  if (error) throw error;
  return data;
}

export async function readMaterial(supabase: Client, workspaceId: string, id: string) {
  const columns = `${fields},idea_id,document,text_body,source_url,video_montage`;
  const read = (select: string) => supabase.from("content_items").select(select)
    .eq("workspace_id", workspaceId).eq("id", id).maybeSingle<StudioItem & { video_montage: unknown }>();
  let current = await read(`${columns},local_video_path,planning_note`);
  if (current.error && ["42703", "PGRST204"].includes(current.error.code)) {
    current = await read(`${columns},local_video_path`);
    if (current.error && ["42703", "PGRST204"].includes(current.error.code)) current = await read(columns);
  }
  const { data, error } = current;
  if (error) throw error;
  if (data?.format === "carousel" && data.document) return { ...data, document: carouselDocumentSchema.parse(data.document) };
  return data;
}

export async function readSourceIdea(supabase: Client, workspaceId: string, id: string) {
  const { data, error } = await supabase.from("ideas").select("id,title,note")
    .eq("workspace_id", workspaceId).eq("id", id).is("deleted_at", null).maybeSingle<{ id: string; title: string; note: string }>();
  if (error) throw error;
  return data;
}

export async function readPlatforms(supabase: Client) {
  const { data, error } = await supabase.from("platforms").select("key,label").order("position").returns<Platform[]>();
  if (error) throw error;
  return data;
}

export async function readVariants(supabase: Client, workspaceId: string, itemId: string) {
  const { data, error } = await supabase.from("content_variants").select("platform_key,revision,text_body,hashtags,created_at")
    .eq("workspace_id", workspaceId).eq("item_id", itemId).returns<StudioVariant[]>();
  if (error) throw error;
  return data;
}

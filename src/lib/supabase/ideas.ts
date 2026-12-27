import "server-only";

import type { Idea } from "@/lib/ideas";
import type { createSupabase } from "./server";

type Client = NonNullable<Awaited<ReturnType<typeof createSupabase>>>;
type IdeaRow = { materials?: Idea["materials"]; favorite?: boolean; media_ids?: string[]; id: string; title: string; note: string; created_at: string; revision: number; deleted_at: string | null };

export async function findWorkspace(supabase: Client, userId: string) {
  const { data, error } = await supabase.from("workspaces").select("id").eq("owner_id", userId).maybeSingle<{ id: string }>();
  if (error) throw error;
  return data?.id;
}

export async function ensureWorkspace(supabase: Client, userId: string) {
  const { error } = await supabase.from("workspaces").upsert(
    { owner_id: userId },
    { onConflict: "owner_id", ignoreDuplicates: true },
  );
  if (error) throw error;
  const id = await findWorkspace(supabase, userId);
  if (!id) throw new Error("Workspace unavailable.");
  return id;
}

function toIdea(row: IdeaRow) {
  return { id: row.id, title: row.title, note: row.note, createdAt: new Date(row.created_at).toISOString(),
    materials: row.materials, favorite: row.favorite, mediaIds: row.media_ids, revision: row.revision, deleted: Boolean(row.deleted_at) };
}

export async function listCloudIdeas(supabase: Client, userId: string, recentOnly: boolean) {
  const workspace = await findWorkspace(supabase, userId);
  if (!workspace) return [];

  const queryIdeas = () => supabase.from("ideas")
    .select(recentOnly ? "*" : "*,materials:content_items!content_items_workspace_id_idea_id_fkey(id,title,format)")
    .eq("workspace_id", workspace);

  if (recentOnly) {
    const { data, error } = await queryIdeas().is("deleted_at", null).order("created_at", { ascending: false })
      .order("id", { ascending: false }).limit(3).returns<IdeaRow[]>();
    if (error) throw error;
    return data.map(toIdea);
  }

  const ideas: IdeaRow[] = [];
  const pageSize = 250;
  let cursor: string | undefined;
  for (;;) {
    const query = queryIdeas().order("id").limit(pageSize);
    if (cursor) query.gt("id", cursor);
    const { data, error } = await query.returns<IdeaRow[]>();
    if (error) throw error;
    ideas.push(...data);
    const last = data.at(-1);
    if (!last) break;
    cursor = last.id;
  }
  return ideas.map(toIdea).sort((left, right) =>
    right.createdAt.localeCompare(left.createdAt) || right.id.localeCompare(left.id));
}

export async function insertCloudIdeas(supabase: Client, userId: string, ideas: Idea[]) {
  const workspaceId = await ensureWorkspace(supabase, userId);
  const withMetadata = ideas.some((idea) => idea.favorite || idea.mediaIds?.length);
  const { data, error } = await supabase.from("ideas")
    .upsert(ideas.map(({ id, title, note, createdAt, favorite, mediaIds }) => ({
      ...(withMetadata ? { favorite: favorite ?? false, media_ids: mediaIds ?? [] } : {}),
      workspace_id: workspaceId, id, title, note, created_at: createdAt,
    })), { onConflict: "workspace_id,id", ignoreDuplicates: true })
    .select("id");
  if (error) throw error;
  return data.length;
}

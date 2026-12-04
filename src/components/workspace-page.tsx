import { redirect } from "next/navigation";
import { Workspace } from "@/components/workspace";
import { LocalFolderSettings } from "@/components/local-folder-settings";
import type { Idea } from "@/lib/ideas";
import type { Section } from "@/lib/sections";
import { findWorkspace, listCloudIdeas } from "@/lib/supabase/ideas";
import { createSupabase, getIdentity } from "@/lib/supabase/server";
import { listRecentDrafts } from "@/lib/supabase/studio";
import type { StudioItemSummary } from "@/lib/studio";

export async function WorkspacePage({ section }: { section: Section }) {
  const supabase = await createSupabase("read");
  if (!supabase) return <Workspace section={section} />;

  const identity = await getIdentity(supabase);
  if (!identity) redirect("/login");

  let ideas: Idea[] = [];
  let drafts: StudioItemSummary[] | null | undefined;
  let failed = false;
  if (section === "today") {
    const [ideaResult, draftResult] = await Promise.allSettled([
      listCloudIdeas(supabase, identity.id, true),
      findWorkspace(supabase, identity.id).then((workspace) => workspace ? listRecentDrafts(supabase, workspace) : []),
    ]);
    if (ideaResult.status === "fulfilled") ideas = ideaResult.value;
    else failed = true;
    drafts = draftResult.status === "fulfilled" ? draftResult.value : null;
  } else if (section === "ideas") {
    try {
      ideas = await listCloudIdeas(supabase, identity.id, false);
    } catch {
      failed = true;
    }
  }

  return (
    <Workspace key={identity.id} section={section} drafts={drafts} cloud={{ userId: identity.id, ideas, failed }}>
      {section === "settings" && <LocalFolderSettings account={identity.id} />}
    </Workspace>
  );
}

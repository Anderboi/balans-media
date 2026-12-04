import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { MaterialEditor } from "@/components/studio/material-editor";
import { Workspace } from "@/components/workspace";
import { studioPackageFolder, type StudioPackage } from "@/lib/studio";
import { publicationWorkspace, readMaterialPublications } from "@/lib/supabase/publications";
import { createSupabase, getIdentity } from "@/lib/supabase/server";
import { readMaterial, readPlatforms, readSourceIdea, readVariants } from "@/lib/supabase/studio";

export const metadata: Metadata = { title: "Редактор · Studio" };

export default async function MaterialPage({ params }: { params: Promise<{ id: string }> }) {
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) notFound();
  const supabase = await createSupabase("read");
  if (!supabase) redirect("/studio");
  const identity = await getIdentity(supabase);
  if (!identity) redirect("/login");
  const cloud = { userId: identity.id, ideas: [], failed: false };

  const { id: workspace, today } = await publicationWorkspace(supabase, identity.id);
  if (!workspace) notFound();
  const item = await readMaterial(supabase, workspace, id.data);
  if (!item) notFound();
  const [platforms, variants, publications, packageInfo, idea] = await Promise.all([
    readPlatforms(supabase), readVariants(supabase, workspace, item.id),
    readMaterialPublications(supabase, workspace, item.id),
    item.package_id ? supabase.from("content_packages").select("id,title,folder_name").eq("workspace_id", workspace)
      .eq("id", item.package_id).maybeSingle<StudioPackage>() : null,
    item.idea_id ? readSourceIdea(supabase, workspace, item.idea_id) : null,
  ]);

  return (
    <Workspace section="studio" pageTitle={item.title} cloud={cloud}>
      <MaterialEditor key={item.id} userId={identity.id} material={item} platforms={platforms} variants={variants}
        publications={publications} today={today}
        packageTitle={packageInfo?.data?.title}
        packageFolder={packageInfo?.data ? studioPackageFolder(packageInfo.data) : undefined} ideaTitle={idea?.title} />
    </Workspace>
  );
}

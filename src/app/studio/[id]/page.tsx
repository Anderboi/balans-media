import type { Metadata } from "next";
import { readSettings } from "@/lib/supabase/settings";
import { defaults, studioPlatforms } from "@/lib/workspace-settings";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { MaterialEditor } from "@/components/studio/material-editor";
import { Workspace } from "@/components/workspace";
import { studioPackageFolder, type StudioPackage } from "@/lib/studio";
import {
  publicationWorkspace,
  readMaterialPublications,
} from "@/lib/supabase/publications";
import { createSupabase, getIdentity } from "@/lib/supabase/server";
import {
  readMaterial,
  readPlatforms,
  readSourceIdea,
  readVariants,
} from "@/lib/supabase/studio";
import { montageSchema, interiorTemplate } from "@/lib/video/model";

export const metadata: Metadata = { title: "Редактор · Studio" };

export default async function MaterialPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ platform?: string | string[] }>;
}) {
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) notFound();
  const supabase = await createSupabase("read");
  if (!supabase) redirect("/studio");
  const identity = await getIdentity(supabase);
  if (!identity) redirect("/login");
  const cloud = { userId: identity.id, ideas: [], failed: false };

  const { id: workspace, today } = await publicationWorkspace(
    supabase,
    identity.id,
  );
  if (!workspace) notFound();
  const item = await readMaterial(supabase, workspace, id.data);
  if (!item) notFound();
  const [
    platforms,
    variants,
    { publications, publishedPlatforms, deferredAvailable },
    packageInfo,
    idea,
  ] = await Promise.all([
    Promise.all([
      readPlatforms(supabase),
      readSettings(supabase, identity.id).catch(() => ({ settings: defaults })),
    ]).then(([rows, preferences]) =>
      studioPlatforms(rows, preferences.settings),
    ),
    readVariants(supabase, workspace, item.id),
    readMaterialPublications(supabase, workspace, item.id),
    item.package_id
      ? supabase
          .from("content_packages")
          .select("id,title,folder_name")
          .eq("workspace_id", workspace)
          .eq("id", item.package_id)
          .maybeSingle<StudioPackage>()
      : null,
    item.idea_id ? readSourceIdea(supabase, workspace, item.idea_id) : null,
  ]);
  const { video_montage, ...material } = item;
  const montage =
    material.format === "video"
      ? montageSchema.safeParse(video_montage).data
      : undefined;
  const project = montage?.project;
  const previewAssetId = project?.sceneProject
    ? project.sceneProject.scenes[0]?.mediaSlots.main?.assetId
    : project?.motionTemplateId === "material-editorial" ||
        project?.motionTemplateId === "material-editorial-v2"
      ? project.editorial?.intro.assetId
      : project?.motionTemplateId === interiorTemplate
        ? project.interior?.cover.enabled
          ? project.interior.cover.media.assetId
          : project.interior?.scenes[0]?.media.assetId
        : (project?.materials?.interior ?? project?.scenes[0]?.assetId);
  const previewAsset = project?.assets.find(({ id }) => id === previewAssetId);
  const requestedPlatform = (await searchParams).platform;
  const openPlatform = variants.find(
    ({ platform_key }) => platform_key === requestedPlatform,
  )?.platform_key;

  return (
    <Workspace
      section="studio"
      studioSection={material.format === "video" ? "videos" : "all"}
      embeddedHeading
      cloud={cloud}
    >
      <MaterialEditor
        key={item.id}
        userId={identity.id}
        material={material}
        platforms={platforms}
        variants={variants}
        publications={publications}
        deferredAvailable={deferredAvailable}
        publishedPlatforms={publishedPlatforms}
        today={today}
        openPlatform={openPlatform}
        videoOutput={montage?.output?.path}
        videoPreviewAsset={previewAsset}
        packageTitle={packageInfo?.data?.title}
        packageFolder={
          packageInfo?.data ? studioPackageFolder(packageInfo.data) : undefined
        }
        ideaTitle={idea?.title}
        ideaNote={idea?.note}
      />
    </Workspace>
  );
}

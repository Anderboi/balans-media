import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { Workspace } from "@/components/workspace";
import { VideoMontage } from "@/components/studio/video-montage";
import { SceneWorkshop } from "@/components/studio/scene-workshop";
import { findWorkspace } from "@/lib/supabase/ideas";
import { createSupabase, getIdentity } from "@/lib/supabase/server";
import { studioPackageFolder, type StudioPackage } from "@/lib/studio";
import { montageSchema, newProject } from "@/lib/video/model";

export default async function MontagePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) notFound();
  const client = await createSupabase("read");
  if (!client) redirect("/studio");
  const identity = await getIdentity(client);
  if (!identity) redirect("/login");
  const workspace = await findWorkspace(client, identity.id);
  if (!workspace) notFound();
  const { data: item, error } = await client
    .from("content_items")
    .select("title,revision,package_id,video_montage")
    .eq("workspace_id", workspace)
    .eq("id", id.data)
    .eq("format", "video")
    .maybeSingle<{
      title: string;
      revision: number;
      package_id: string | null;
      video_montage: unknown;
    }>();
  if (error) throw new Error("Не удалось открыть монтаж.");
  if (!item) notFound();
  const { data: pack } = item.package_id
    ? await client
        .from("content_packages")
        .select("id,title,folder_name")
        .eq("workspace_id", workspace)
        .eq("id", item.package_id)
        .maybeSingle<StudioPackage>()
    : { data: null };
  const saved = montageSchema.safeParse(item.video_montage);
  const project = saved.data?.project ?? newProject(item.title);
  return (
    <Workspace
      section="studio"
      studioSection="videos"
      pageTitle="Монтаж"
      cloud={{ userId: identity.id, ideas: [], failed: false }}
    >
      {project.sceneProject ? (
        <SceneWorkshop
          userId={identity.id}
          workspaceId={workspace}
          video={{ itemId: id.data, project, revision: item.revision }}
        />
      ) : (
        <VideoMontage
          itemId={id.data}
          userId={identity.id}
          workspaceId={workspace}
          title={item.title}
          revision={item.revision}
          project={project}
          outputPath={saved.data?.output?.path}
          packageFolder={pack ? studioPackageFolder(pack) : undefined}
        />
      )}
    </Workspace>
  );
}

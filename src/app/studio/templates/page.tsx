import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { Workspace } from "@/components/workspace";
import { StudioNav } from "@/components/studio/studio-nav";
import { TemplateLibrary } from "@/components/studio/template-library";
import { SceneWorkshop } from "@/components/studio/scene-workshop";
import { createSupabase, getIdentity } from "@/lib/supabase/server";
import { findWorkspace } from "@/lib/supabase/ideas";
import { listVideoTemplates, readMotionApprovals, readVideoTemplate } from "@/lib/supabase/video-templates";
import { templateScenes, systemStarter } from "@/lib/video/video-template";
import { interiorTemplate, videoTemplates } from "@/lib/video/model";

const systemTitles: Record<string, string> = {
  "clay-story": "Clay Story",
  ...Object.fromEntries(Object.entries(videoTemplates).filter(([id]) => id !== "educational" && id !== interiorTemplate)
    .map(([id, entry]) => [id, entry.title])),
};

export default async function TemplatesPage({ searchParams }: {
  searchParams: Promise<{ edit?: string; copy?: string }>;
}) {
  const client = await createSupabase("read");
  const user = client ? await getIdentity(client) : null;
  if (client && !user) redirect("/login");
  const cloud = user ? { userId: user.id, ideas: [], failed: false } : undefined;
  const workspace = client && user ? await findWorkspace(client, user.id) : null;
  const { edit, copy } = await searchParams;

  async function content() {
    if (!client || !user) return <p className="studio-empty">Войдите в рабочую область, чтобы сохранять шаблоны.</p>;
    if (!edit && !copy) return <TemplateLibrary userId={user.id} workspaceId={workspace ?? undefined} templates={workspace ? await listVideoTemplates(client, workspace) : []} />;
    const source = copy ?? edit;
    const valid = z.uuid().safeParse(source);
    const record = valid.success && workspace ? await readVideoTemplate(client, workspace, valid.data) : null;
    const system = copy && Object.hasOwn(systemTitles, copy) ? systemTitles[copy] : null;
    if (edit !== "new" && !record && !system) return null;
    if (edit && record?.archived) return null;
    const title = copy ? `Копия — ${record?.title ?? system}`.slice(0, 160) : record?.title ?? "";
    return <>
      {system && <p className="muted">Редактируемая заготовка по структуре системного шаблона. Для монтажа используются макеты Scene Engine.</p>}
      <SceneWorkshop key={source} userId={user.id} workspaceId={workspace ?? undefined} template={{ title,
        scenes: record ? templateScenes(record.definition, true) : system ? systemStarter(copy!) : [],
        experimental: record?.definition.experimental ?? Boolean(system), record: edit ? record ?? undefined : undefined,
        approvals: workspace ? await readMotionApprovals(client, workspace) : {},
      }} />
    </>;
  }
  const screen = await content().catch(() => <p role="alert">Не удалось загрузить шаблоны. Обновите страницу.</p>);
  if (!screen) notFound();
  return <Workspace section="studio" pageTitle={edit || copy ? "Редактор шаблона" : "Шаблоны"} cloud={cloud}>
    <StudioNav current="templates" />
    {screen}
  </Workspace>;
}

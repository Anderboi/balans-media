import { readSettings } from "@/lib/supabase/settings";
import { defaults, studioPlatforms, zoneLabel } from "@/lib/workspace-settings";
import type { Metadata } from "next";
import { dateInZone } from "@/lib/publications";
import "./materials.css";
import { redirect } from "next/navigation";
import { z } from "zod";
import { ScheduleCovers } from "@/components/schedule/schedule-cover";
import { readMaterialCovers } from "@/lib/supabase/schedule-covers";
import { StudioLibrary } from "@/components/studio/library";
import { Workspace } from "@/components/workspace";
import type { StudioPackage } from "@/lib/studio";
import { findWorkspace } from "@/lib/supabase/ideas";
import { createSupabase, getIdentity } from "@/lib/supabase/server";
import {
  listMaterials,
  listPackages,
  readPlatforms,
  readSourceIdea,
} from "@/lib/supabase/studio";

type StudioQuery = Promise<{ idea?: string; format?: string; media?: string }>;

export async function generateMetadata({ searchParams }: { searchParams: StudioQuery }): Promise<Metadata> {
  return { title: (await searchParams).format === "video" ? "Видеоролики" : "Материалы" };
}

export default async function StudioPage({
  searchParams,
}: {
  searchParams: StudioQuery;
}) {
  const query = await searchParams;

  const studioSection = query.format === "video" ? "videos" : "all";
  const supabase = await createSupabase("read");

  if (!supabase)
    return (
      <Workspace section="studio" studioSection={studioSection}>
        <p className="studio-empty">
          Подключите рабочую область для доступа к материалам.
        </p>
      </Workspace>
    );
  const identity = await getIdentity(supabase);
  if (!identity) redirect("/login");
  const cloud = { userId: identity.id, ideas: [], failed: false };
  const mediaId = z.uuid().safeParse(query.media).data;
  const source = z.uuid().safeParse(query.idea);
  const empty: [StudioPackage[], Awaited<ReturnType<typeof listMaterials>>, null] = [[], [], null];

  const workspace = findWorkspace(supabase, identity.id);
  const studio = workspace.then((workspaceId) =>
    workspaceId
      ? Promise.all([
          listPackages(supabase, workspaceId),
          listMaterials(supabase, workspaceId),
          source.success
            ? readSourceIdea(supabase, workspaceId, source.data)
            : null,
        ])
      : empty,
  );
  const data = await Promise.all([
    studio,
    readPlatforms(supabase),
    readSettings(supabase, identity.id).catch(() => ({ settings: defaults })),
  ]).catch(() => null);
  if (!data) {
    return (
      <Workspace section="studio" studioSection={studioSection} cloud={cloud}>
        <p role="alert" className="studio-empty">
          Не удалось загрузить Studio. Обновите страницу.
        </p>
      </Workspace>
    );
  }
  const [[packages, items, idea], platforms, preferences] = data;
  const workspaceId = await workspace;
  const videosOnly = studioSection === "videos";
  const visible = videosOnly ? items.filter(item => item.format === "video") : items;
  const visuals = visible.filter(item => item.format === "video" || item.format === "carousel").map(item => item.id);
  const covers = workspaceId ? await readMaterialCovers(supabase, workspaceId, visuals).catch(() => ({})) : {};
  const titles = (a: { title: string }, b: { title: string }) =>
    a.title.localeCompare(b.title, "ru");
  return (
    <Workspace section="studio" studioSection={studioSection} cloud={cloud} embeddedHeading>
      {source.success && !idea && (
        <p className="form-error" role="status">
          Исходная идея недоступна.
        </p>
      )}
      <ScheduleCovers userId={identity.id} sources={covers}>
        <StudioLibrary
          key={studioSection + ":" + (mediaId ?? idea?.id ?? "standalone")}
          videosOnly={videosOnly}
          timeZone={preferences.settings.zone}
          today={dateInZone(preferences.settings.zone)}
          mediaId={mediaId}
          userId={identity.id}
          zone={zoneLabel(preferences.settings.zone)}
          platforms={studioPlatforms(platforms, preferences.settings)}
          packages={[...packages].sort(titles)}
          items={visible}
          idea={idea ? { id: idea.id, title: idea.title } : null}
        />
      </ScheduleCovers>
    </Workspace>
  );
}

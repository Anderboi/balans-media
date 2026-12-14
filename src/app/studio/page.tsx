import { readSettings } from "@/lib/supabase/settings";
import { defaults, studioPlatforms, zoneLabel } from "@/lib/workspace-settings";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { z } from "zod";
import { StudioLibrary } from "@/components/studio/library";
import { Workspace } from "@/components/workspace";
import type { LibraryItem } from "@/lib/studio-library";
import type { StudioPackage } from "@/lib/studio";
import { findWorkspace } from "@/lib/supabase/ideas";
import { createSupabase, getIdentity } from "@/lib/supabase/server";
import {
  listMaterials,
  listPackages,
  readPlatforms,
  readSourceIdea,
} from "@/lib/supabase/studio";

export const metadata: Metadata = { title: "Studio" };

export default async function StudioPage({
  searchParams,
}: {
  searchParams: Promise<{ idea?: string; format?: string; media?: string }>;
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
  const empty: [StudioPackage[], LibraryItem[], null] = [[], [], null];

  const studio = findWorkspace(supabase, identity.id).then((workspaceId) =>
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
  const titles = (a: { title: string }, b: { title: string }) =>
    a.title.localeCompare(b.title, "ru");
  return (
    <Workspace section="studio" studioSection={studioSection} cloud={cloud}>
      {source.success && !idea && (
        <p className="form-error" role="status">
          Исходная идея недоступна.
        </p>
      )}
      <StudioLibrary
        key={mediaId ?? idea?.id ?? "standalone"}
        mediaId={mediaId}
        userId={identity.id}
        zone={zoneLabel(preferences.settings.zone)}
        platforms={studioPlatforms(platforms, preferences.settings)}
        packages={[...packages].sort(titles)}
        items={items
          .filter((item) => query.format !== "video" || item.format === "video")
          .sort(titles)}
        idea={idea ? { id: idea.id, title: idea.title } : null}
      />
    </Workspace>
  );
}

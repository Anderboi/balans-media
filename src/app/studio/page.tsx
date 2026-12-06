import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { z } from "zod";
import { StudioLibrary } from "@/components/studio/library";
import { Workspace } from "@/components/workspace";
import type { StudioItemSummary, StudioPackage } from "@/lib/studio";
import { findWorkspace } from "@/lib/supabase/ideas";
import { createSupabase, getIdentity } from "@/lib/supabase/server";
import { listMaterials, listPackages, readPlatforms, readSourceIdea } from "@/lib/supabase/studio";

export const metadata: Metadata = { title: "Studio" };

export default async function StudioPage({ searchParams }: { searchParams: Promise<{ idea?: string }> }) {
  const supabase = await createSupabase("read");
  if (!supabase) return <Workspace section="studio"><MotionLabLink /></Workspace>;
  const identity = await getIdentity(supabase);
  if (!identity) redirect("/login");
  const cloud = { userId: identity.id, ideas: [], failed: false };
  const source = z.uuid().safeParse((await searchParams).idea);
  const empty: [StudioPackage[], StudioItemSummary[], null] = [[], [], null];

  const studio = findWorkspace(supabase, identity.id).then((workspaceId) =>
    workspaceId ? Promise.all([
      listPackages(supabase, workspaceId),
      listMaterials(supabase, workspaceId),
      source.success ? readSourceIdea(supabase, workspaceId, source.data) : null,
    ]) : empty
  );
  const data = await Promise.all([studio, readPlatforms(supabase)]).catch(() => null);
  if (!data) {
    return <Workspace section="studio" cloud={cloud}><MotionLabLink /><p role="alert" className="studio-empty">Не удалось загрузить Studio. Обновите страницу.</p></Workspace>;
  }
  const [[packages, items, idea], platforms] = data;
  const titles = (a: { title: string }, b: { title: string }) => a.title.localeCompare(b.title, "ru");
  return (
    <Workspace section="studio" cloud={cloud}>
      <MotionLabLink />
      {source.success && !idea && <p className="form-error" role="status">Исходная идея недоступна.</p>}
      <StudioLibrary key={idea?.id ?? "standalone"} userId={identity.id}
        platforms={platforms}
        packages={[...packages].sort(titles)} items={[...items].sort(titles)}
        idea={idea ? { id: idea.id, title: idea.title } : null} />
    </Workspace>
  );
}

function MotionLabLink() {
  return <div className="studio-meta"><Link className="section-link" href="/studio/motion-lab">Motion Lab →</Link></div>;
}

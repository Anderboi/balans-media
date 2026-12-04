import { redirect } from "next/navigation";
import { Workspace } from "@/components/workspace";
import { LocalFolderSettings } from "@/components/local-folder-settings";
import { ArchiveView, ScheduleView } from "@/components/publication-views";
import type { Idea } from "@/lib/ideas";
import type { Section } from "@/lib/sections";
import { findWorkspace, listCloudIdeas } from "@/lib/supabase/ideas";
import { createSupabase, getIdentity } from "@/lib/supabase/server";
import { listRecentDrafts } from "@/lib/supabase/studio";
import type { StudioItemSummary } from "@/lib/studio";
import { calendarDate, dateInZone, shiftDate, weekStart, type PublicationEntry } from "@/lib/publications";
import { publicationWorkspace, readPublicationEntries, readTodayPublications } from "@/lib/supabase/publications";

export async function WorkspacePage({ section, week }: { section: Section; week?: string }) {
  const supabase = await createSupabase("read");
  if (!supabase) return <Workspace section={section} />;

  const identity = await getIdentity(supabase);
  if (!identity) redirect("/login");

  let ideas: Idea[] = [];
  let drafts: StudioItemSummary[] | null | undefined;
  let releases: Awaited<ReturnType<typeof readTodayPublications>> | null | undefined;
  let failed = false;
  if (section === "today") {
    const [ideaResult, draftResult, publicationResult] = await Promise.allSettled([
      listCloudIdeas(supabase, identity.id, true),
      findWorkspace(supabase, identity.id).then((workspace) => workspace ? listRecentDrafts(supabase, workspace) : []),
      publicationWorkspace(supabase, identity.id).then(({ id, today }) => id
        ? readTodayPublications(supabase, id, today) : { today: [], upcoming: [], reserve: 0 }),
    ]);
    if (ideaResult.status === "fulfilled") ideas = ideaResult.value;
    else failed = true;
    drafts = draftResult.status === "fulfilled" ? draftResult.value : null;
    releases = publicationResult.status === "fulfilled" ? publicationResult.value : null;
  } else if (section === "ideas") {
    try {
      ideas = await listCloudIdeas(supabase, identity.id, false);
    } catch {
      failed = true;
    }
  }

  const cloud = { userId: identity.id, ideas, failed };
  if (section === "schedule" || section === "archive") {
    let entries: PublicationEntry[] = [];
    let today = dateInZone("Europe/Moscow");
    let start = weekStart(calendarDate.safeParse(week).data ?? today);
    let loadFailed = false;
    try {
      const context = await publicationWorkspace(supabase, identity.id);
      today = context.today;
      start = weekStart(calendarDate.safeParse(week).data ?? today);
      if (context.id) entries = await readPublicationEntries(supabase, context.id, section === "schedule"
        ? { kind: "schedule", from: start, to: shiftDate(start, 6) } : { kind: "archive" });
    } catch {
      loadFailed = true;
    }
    return <Workspace key={identity.id} section={section} cloud={cloud}>
      {section === "schedule" ? <ScheduleView entries={entries} start={start} today={today} failed={loadFailed} />
        : <ArchiveView entries={entries} failed={loadFailed} />}
    </Workspace>;
  }
  return (
    <Workspace key={identity.id} section={section} drafts={drafts} releases={releases} cloud={cloud}>
      {section === "settings" && <LocalFolderSettings account={identity.id} />}
    </Workspace>
  );
}

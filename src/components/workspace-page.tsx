import { redirect } from "next/navigation";
import { Workspace } from "@/components/workspace";
import { MediaLibrary } from "@/components/media-library";
import { SettingsPanel } from "@/components/settings-panel";
import { readSettings } from "@/lib/supabase/settings";
import { zoneLabel } from "@/lib/workspace-settings";
import { ScheduleZone } from "@/components/schedule/zone";
import { ArchiveView } from "@/components/publication-views";
import { ScheduleEditingProvider } from "@/components/schedule/schedule-editing";
import { ScheduleTemplateAction } from "@/components/schedule/schedule-template-action";
import { ScheduleMonth } from "@/components/schedule/schedule-month";
import { ScheduleCovers, type CoverSource } from "@/components/schedule/schedule-cover";
import { monthRange, scheduleFilters } from "@/lib/schedule-month";
import { readScheduleCovers } from "@/lib/supabase/schedule-covers";
import { ScheduleView } from "@/components/schedule/schedule-view";
import type { Idea } from "@/lib/ideas";
import type { Section } from "@/lib/sections";
import { findWorkspace, listCloudIdeas } from "@/lib/supabase/ideas";
import { createSupabase, getIdentity } from "@/lib/supabase/server";
import { listRecentDrafts, readPlatforms } from "@/lib/supabase/studio";
import type { Platform, StudioItemSummary } from "@/lib/studio";
import { defaultSchedule } from "@/lib/schedule-template";
import { calendarDate, dateInZone, shiftDate, weekStart, type PublicationEntry } from "@/lib/publications";
import { publicationWorkspace, readPublicationEntries, readScheduleTemplate, readTodayPublications } from "@/lib/supabase/publications";

export async function WorkspacePage({ editTemplateOnOpen, section, week, month, platform, format }: { editTemplateOnOpen?: boolean; section: Section; week?: string; month?: string; platform?: string; format?: string }) {
  const supabase = await createSupabase("read");
  if (!supabase) return <Workspace section={section} />;

  const identity = await getIdentity(supabase);
  if (!identity) redirect("/login");

  let ideas: Idea[] = [];
  let knownIdeaIds: string[] | undefined;
  let drafts: StudioItemSummary[] | null | undefined;
  let releases: Awaited<ReturnType<typeof readTodayPublications>> | null | undefined;
  let failed = false;
  if (section === "today") {
    const [ideaResult, draftResult, publicationResult] = await Promise.allSettled([
      listCloudIdeas(supabase, identity.id, true),
      findWorkspace(supabase, identity.id).then((workspace) => workspace ? listRecentDrafts(supabase, workspace) : []),
      publicationWorkspace(supabase, identity.id).then(({ id, today, timeZone }) => id
        ? readTodayPublications(supabase, id, today, timeZone) : undefined),
    ]);
    if (ideaResult.status === "fulfilled") ideas = ideaResult.value;
    else failed = true;
    drafts = draftResult.status === "fulfilled" ? draftResult.value : null;
    releases = publicationResult.status === "fulfilled" ? publicationResult.value : null;
  } else if (section === "ideas") {
    try {
      const entries = await listCloudIdeas(supabase, identity.id, false);
      ideas = entries.filter(({ deleted }) => !deleted);
      knownIdeaIds = entries.map(({ id }) => id);
    } catch {
      failed = true;
    }
  }

  const preferences = ["settings", "ideas", "today"].includes(section)
    ? await readSettings(supabase, identity.id).catch(() => null) : null;
  const cloud = { userId: identity.id, ideas, failed, knownIdeaIds, settings: preferences?.settings };
  if (section === "settings") {
    const platforms = await readPlatforms(supabase).catch(() => []);
    return <Workspace key={identity.id} section={section} cloud={cloud}>
      <SettingsPanel user={identity.id} initial={preferences} platforms={platforms} />
    </Workspace>;
  }
  if (section === "schedule" || section === "archive") {
    let entries: PublicationEntry[] = [];
    let zone = "Europe/Moscow";
    let today = dateInZone(zone);
    let start = weekStart(calendarDate.safeParse(week).data ?? today);
    let loadFailed = false;
    let template: Awaited<ReturnType<typeof readScheduleTemplate>> = { slots: defaultSchedule, revision: 0, effectiveFrom: null };
    let editTemplate = template;
    let editFrom = shiftDate(weekStart(today), 7);
    let platforms: Platform[] = [];
    const monthly = section === "schedule" && typeof month === "string";
    let monthTemplates: typeof template.slots[] = [];
    let covers: Record<string, CoverSource> = {};
    try {
      const context = await publicationWorkspace(supabase, identity.id);
      zone = context.timeZone;
      today = context.today;
      start = weekStart(calendarDate.safeParse(week).data ?? today);
      if (context.id && section === "schedule") {
        if (monthly) {
          const range = monthRange(month, today);
          [entries, platforms, monthTemplates] = await Promise.all([
            readPublicationEntries(supabase, context.id, { kind: "schedule", from: range.start, to: range.end, excludeReserve: true }),
            readPlatforms(supabase),
            Promise.all(range.weeks.map(async (monday) => (await readScheduleTemplate(supabase, context.id!, monday)).slots)),
          ]);
        } else {
          editFrom = start > today ? start : shiftDate(weekStart(today), 7);
          const viewedTemplate = readScheduleTemplate(supabase, context.id, start);
          [entries, template, platforms, editTemplate] = await Promise.all([
            readPublicationEntries(supabase, context.id, { kind: "schedule", from: start, to: shiftDate(start, 6), includeEarlier: start === weekStart(today) }),
            viewedTemplate, readPlatforms(supabase),
            editFrom === start ? viewedTemplate : readScheduleTemplate(supabase, context.id, editFrom),
          ]);
        }
        covers = await readScheduleCovers(supabase, context.id, entries).catch(() => ({}));
      } else if (context.id) entries = await readPublicationEntries(supabase, context.id, { kind: "archive" });
    } catch {
      loadFailed = true;
    }
    if (section === "schedule") {
      const filters = scheduleFilters(platforms, platform, format);
      if (monthly) return <Workspace section="schedule" cloud={cloud} wide pageSubtitle={"Обзор месяца · " + zoneLabel(zone)}>
        <ScheduleCovers userId={identity.id} sources={covers}>
          <ScheduleMonth key={[month, filters.platform, filters.format].join(":")} range={monthRange(month, today)} today={today}
            templates={monthTemplates} entries={entries} platforms={platforms} initialFilters={filters} failed={loadFailed} />
        </ScheduleCovers>
      </Workspace>;
      return <ScheduleZone.Provider value={zone}><ScheduleEditingProvider key={String(editTemplateOnOpen)} initialEditing={editTemplateOnOpen && !loadFailed && Boolean(platforms.length)}>
        <Workspace key={identity.id} section={section} cloud={cloud} wide pageSubtitle="Еженедельный ритм публикаций"
          pageAction={<ScheduleTemplateAction startsOn={editFrom} disabled={loadFailed || !platforms.length} />}>
          <ScheduleCovers userId={identity.id} sources={covers}>
            <ScheduleView key={[start, filters.platform, filters.format].join(":")} initialFilters={filters} focusDate={calendarDate.safeParse(week).data} userId={identity.id} entries={entries} start={start} today={today}
              template={template} editFrom={editFrom} editTemplate={editTemplate} platforms={platforms} failed={loadFailed} />
          </ScheduleCovers>
        </Workspace>
      </ScheduleEditingProvider></ScheduleZone.Provider>;
    }
    return <Workspace key={identity.id} section={section} cloud={cloud}>
      <ArchiveView entries={entries} failed={loadFailed} />
    </Workspace>;
  }
  return (
    <Workspace key={identity.id} section={section} drafts={drafts} releases={releases} cloud={cloud}>
      {section === "media" && <MediaLibrary userId={identity.id} />}
    </Workspace>
  );
}

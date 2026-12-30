import "server-only";
import { buildToday, forecastDays, forecastWeeks } from "@/lib/today";
import { readPlatforms } from "./studio";
import { shiftDate, dateInZone, type Publication, type PublicationEntry } from "@/lib/publications";
import { findSlotOccupant, occupiedPublicationStatuses, type SlotOccupant } from "@/lib/schedule-slot-occupancy";
import { parseScheduleTemplate } from "@/lib/schedule-template";
import type { createSupabase } from "./server";

type Client = NonNullable<Awaited<ReturnType<typeof createSupabase>>>;
export const publicationFields = "id,item_id,platform_key,revision,status,scheduled_on,published_on,published_url,schedule_slot,scheduled_time,publication_method";
export const joinedFields = publicationFields + ",created_at,material:content_items!publications_material_fk(title,format,status),platform:platforms(label)";

/** Scheduled and published releases that can occupy one weekly-template position. */
export async function readSlotOccupants(
  supabase: Client, workspace: string, date: string, slot: string,
): Promise<SlotOccupant[]> {
  const { data, error } = await supabase.from("publications")
    .select("id,workspace_id,platform_key,status,scheduled_on,schedule_slot")
    .eq("workspace_id", workspace)
    .eq("scheduled_on", date)
    .eq("schedule_slot", slot)
    .in("status", [...occupiedPublicationStatuses])
    .returns<SlotOccupant[]>();
  if (error) throw error;
  return data;
}

/**
 * Shared occupancy check for every server path that assigns a release to a
 * weekly-template slot. The database unique index remains the concurrency
 * guard; this check returns a friendly conflict before the update.
 */
export async function isSlotPositionOccupied(
  supabase: Client,
  target: { workspace: string; date: string; slot: string; platform: string; excludeId?: string },
) {
  const occupants = await readSlotOccupants(supabase, target.workspace, target.date, target.slot);
  return Boolean(findSlotOccupant(occupants, {
    workspaceId: target.workspace,
    date: target.date,
    slotId: target.slot,
    platformKey: target.platform,
  }, target.excludeId));
}

export async function publicationWorkspace(supabase: Client, userId: string) {
  const { data, error } = await supabase.from("workspaces").select("id,time_zone")
    .eq("owner_id", userId).maybeSingle<{ id: string; time_zone: string }>();
  if (error) throw error;
  return { id: data?.id, timeZone: data?.time_zone ?? "Europe/Moscow", today: dateInZone(data?.time_zone ?? "Europe/Moscow") };
}

export async function readScheduleTemplate(supabase: Client, workspaceId: string, day: string) {
  const result = await supabase.rpc("read_schedule_template_version", { target_workspace: workspaceId, target_day: day })
    .single<{ slots: unknown; revision: number; effective_from: string | null }>();
  if (!result.error) return {
    slots: parseScheduleTemplate(result.data.slots), revision: result.data.revision, effectiveFrom: result.data.effective_from,
  };
  // The graph remains readable while the version migration awaits manual application.
  if (!["PGRST202", "42883"].includes(result.error.code)) throw result.error;
  const { data, error } = await supabase.from("workspaces").select("schedule_template,schedule_revision")
    .eq("id", workspaceId).single<{ schedule_template: unknown; schedule_revision: number }>();
  if (error) throw error;
  return { slots: parseScheduleTemplate(data.schedule_template), revision: data.schedule_revision, effectiveFrom: null };
}

export async function readMaterialPublications(supabase: Client, workspace: string, itemId: string, deferredAvailable = true): Promise<{
  publications: Publication[]; publishedPlatforms: string[]; deferredAvailable: boolean;
}> {
  const fields = deferredAvailable ? publicationFields + ",platform_deferred" : publicationFields;
  const list = new Map<string, Publication[]>();
  const publishedPlatforms = new Set<string>();
  for (const status of ["reserve", "scheduled", "published"] as const) {
    const { data, error } = await supabase.from("publications").select(fields)
      .eq("workspace_id", workspace).eq("item_id", itemId).eq("status", status)
      .order("updated_at", { ascending: false }).order("id", { ascending: false }).returns<Publication[]>();
    if (deferredAvailable && error?.code === "42703" && error.message.includes("platform_deferred")) {
      return readMaterialPublications(supabase, workspace, itemId, false);
    }
    if (error) throw error;
    for (const row of data) {
      const releases = list.get(row.platform_key);
      if (!releases) list.set(row.platform_key, [row]);
      else if (status !== "published") releases.push(row);
      if (status === "published") publishedPlatforms.add(row.platform_key);
    }
  }
  return { deferredAvailable, publications: [...list.values()].flat(), publishedPlatforms: [...publishedPlatforms] };
}

type Query = { kind: "schedule"; from: string; to: string; includeEarlier?: boolean; excludeReserve?: boolean } | { kind: "archive" } | { kind: "today"; from: string; to: string };

export async function readPublicationEntries(supabase: Client, workspace: string, scope: Query) {
  const list: PublicationEntry[] = [];
  let after: string | undefined;
  let fields = scope.kind === "archive" ? joinedFields
    : "platform_deferred,is_pinned," + joinedFields.replace("(title,format,status)", "(title,format,status,planning_note)");
  for (;;) {
    const query = supabase.from("publications").select(fields)
      .eq("workspace_id", workspace).order("id").limit(200);
    if (scope.kind === "archive") query.eq("status", "published");
    else if (scope.kind === "today") {
      query.or(`status.eq.reserve,status.eq.scheduled,and(status.eq.published,published_on.eq.${scope.from}),and(status.eq.published,scheduled_on.gte.${scope.from},scheduled_on.lte.${scope.to})`);
    } else query.or(`${scope.excludeReserve ? "" : "status.eq.reserve,"}and(status.eq.scheduled,${scope.includeEarlier ? "" : `scheduled_on.gte.${scope.from},`}scheduled_on.lte.${scope.to}),and(status.eq.published,scheduled_on.gte.${scope.from},scheduled_on.lte.${scope.to}),and(status.eq.published,scheduled_on.is.null,published_on.gte.${scope.from},published_on.lte.${scope.to})`);
    if (after) query.gt("id", after);
    const { data, error } = await query.returns<PublicationEntry[]>();
    if (error) {
      if (fields.startsWith("platform_deferred,") && error.code === "42703" && error.message.includes("platform_deferred")) {
        fields = fields.slice("platform_deferred,".length);
        continue;
      }
      // The local UI can open a schedule before the workspace migration is applied.
      if (fields.includes("planning_note") && error.code === "42703" && error.message.includes("planning_note")) {
        fields = fields.replace(",planning_note", "");
        continue;
      }
      if (fields.includes("is_pinned,") && error.code === "42703" && error.message.includes("is_pinned")) {
        fields = fields.replace("is_pinned,", "");
        continue;
      }
      throw error;
    }
    const last = data.at(-1);
    if (!last) break;
    list.push(...data);
    after = last.id;
  }
  return list.sort((a, b) => {
    const byDate = scope.kind === "archive"
      ? (b.published_on ?? "").localeCompare(a.published_on ?? "")
      : (a.scheduled_on ?? a.published_on ?? "").localeCompare(b.scheduled_on ?? b.published_on ?? "");
    return byDate || a.material.title.localeCompare(b.material.title, "ru") || a.id.localeCompare(b.id);
  });
}

export async function readTodayPublications(supabase: Client, workspace: string, today: string, timeZone?: string) {
  const [entries, templates, platforms] = await Promise.all([
    readPublicationEntries(supabase, workspace, { kind: "today", from: today, to: shiftDate(today, forecastDays - 1) }),
    Promise.all(forecastWeeks(today).map((week) => readScheduleTemplate(supabase, workspace, week))).catch(() => null),
    readPlatforms(supabase).catch(() => []),
  ]);
  return buildToday(today, entries, templates?.map(({ slots }) => slots) ?? null, platforms, timeZone);
}

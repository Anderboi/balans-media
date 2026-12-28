"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { groupMoveError } from "@/lib/publication-group";
import { calendarDate, shiftDate, weekStart, type PublicationEntry } from "@/lib/publications";
import { slotId } from "@/lib/schedule-template";
import type { StudioItemSummary } from "@/lib/studio";
import { studioSlots } from "@/lib/studio-planning";
import { joinedFields, publicationWorkspace, readPublicationEntries, readScheduleTemplate } from "@/lib/supabase/publications";
import { clientFor } from "@/lib/supabase/server";
import { readSettings } from "@/lib/supabase/settings";
import { readPlatforms } from "@/lib/supabase/studio";
import { studioPlatforms } from "@/lib/workspace-settings";

const denied = "Рабочая область недоступна.";

export async function loadStudioSlots(userId: string, itemId: string, start?: string) {
  if (!z.uuid().safeParse(itemId).success || (start !== undefined && !calendarDate.safeParse(start).success)) {
    throw new Error("Некорректная неделя или материал.");
  }
  const client = await clientFor(userId);
  if (!client) throw new Error(denied);
  const { id, today } = await publicationWorkspace(client, userId);
  if (!id) throw new Error(denied);
  const week = weekStart(start && start > today ? start : today);
  const [material, releases, entries, template, platforms, preferences] = await Promise.all([
    client.from("content_items").select("id,title,format,status,package_id,revision")
      .eq("workspace_id", id).eq("id", itemId).eq("status", "ready").single<StudioItemSummary>(),
    client.from("publications").select(joinedFields).eq("workspace_id", id).eq("item_id", itemId).returns<PublicationEntry[]>(),
    readPublicationEntries(client, id, { kind: "schedule", from: week, to: shiftDate(week, 6), excludeReserve: true }),
    readScheduleTemplate(client, id, week), readPlatforms(client), readSettings(client, userId),
  ]);
  if (!material.data || releases.error) throw new Error(denied);
  const options = studioSlots(material.data, releases.data, entries, studioPlatforms(platforms, preferences.settings),
    template.slots, week, today);
  return { week, today, options, revision: template.revision };
}

const revision = z.number().int().min(0).max(2147483646);
const assignment = z.object({
  item: z.uuid(), date: calendarDate, slot: slotId, version: revision,
  choices: z.array(z.object({
    platform: z.string().regex(/^[a-z][a-z0-9_]{0,47}$/), id: z.uuid().nullable(), revision: revision.nullable(),
  })).min(1).max(20),
});

export async function assignStudioReleases(userId: string, input: unknown) {
  const parsed = assignment.safeParse(input);
  if (!parsed.success) return { error: "Проверьте слот и площадки." };
  const client = await clientFor(userId);
  if (!client) return { error: denied };
  const { item, date, slot, version, choices } = parsed.data;
  const { data, error } = await client.rpc("assign_studio_releases", {
    material_id: item, slot_date: date, slot_key: slot, template_version: version, choices,
  });
  if (error) return { error: groupMoveError(error).message };
  if (!Array.isArray(data) || data.length !== choices.length) return { error: "Обновите Studio и проверьте назначение." };
  for (const path of ["/", "/studio", "/schedule", `/studio/${item}`]) revalidatePath(path);
  return { error: null };
}

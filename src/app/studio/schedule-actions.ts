"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { calendarDate, isPastPublicationDate, type Publication, type PublicationEntry } from "@/lib/publications";
import { groupMoveError, groupMoveRequestSchema, type GroupMoveResult } from "@/lib/publication-group";
import { occupiedSlotMessage } from "@/lib/schedule-slot-occupancy";
import { fitsSlot, preserveSlotTargets, slotId, templateSchema } from "@/lib/schedule-template";
import {
  isSlotPositionOccupied, joinedFields, publicationFields, publicationWorkspace, readScheduleTemplate,
} from "@/lib/supabase/publications";
import { clientFor } from "@/lib/supabase/server";
import { readPlatforms } from "@/lib/supabase/studio";

const revision = z.number().int().min(0).max(2_147_483_646);
const moveSchema = z.object({
  id: z.uuid(), revision, templateRevision: revision,
  target: z.object({ date: calendarDate, slot: slotId }).nullable(),
});
const saveTemplateSchema = z.object({ revision, slots: templateSchema });
const conflict = "Данные изменились в другой вкладке. Обновите график.";
const removeReserveSchema = z.object({ id: z.uuid(), revision, itemId: z.uuid() });

export async function removeReserveEntry(userId: string, input: unknown): Promise<{ removed: true } | { error: string }> {
  const request = removeReserveSchema.safeParse(input);
  if (!request.success) return { error: "Выберите выпуск в резерве." };
  const supabase = await clientFor(userId);
  if (!supabase) return { error: "Войдите снова." };
  const { id, revision, itemId } = request.data;
  const unavailable = "Не удалось удалить выпуск из резерва.";
  try {
    const { id: workspace } = await publicationWorkspace(supabase, userId);
    if (!workspace) return { error: "Рабочая область недоступна." };
    const { data, error } = await supabase.from("publications").delete()
      .eq("workspace_id", workspace).eq("id", id).eq("item_id", itemId)
      .eq("status", "reserve").eq("revision", revision).select("id").maybeSingle();
    if (error) return { error: unavailable };
    if (!data) {
      const existing = await supabase.from("publications").select("id").eq("workspace_id", workspace)
        .eq("id", id).maybeSingle();
      if (existing.error) return { error: unavailable };
      if (existing.data) return { error: conflict };
    }
    revalidatePath("/");
    revalidatePath("/schedule");
    revalidatePath(`/studio/${itemId}`);
    return { removed: true };
  } catch { return { error: unavailable }; }
}

export async function saveScheduleTemplate(userId: string, input: unknown): Promise<{ revision: number } | { error: string }> {
  const request = saveTemplateSchema.safeParse(input);
  if (!request.success) return { error: "Укажите название, время и хотя бы одну площадку для каждого слота." };
  const supabase = await clientFor(userId);
  if (!supabase) return { error: "Войдите снова." };
  try {
    const { id } = await publicationWorkspace(supabase, userId);
    if (!id) return { error: "Рабочая область недоступна." };
    const platforms = new Set((await readPlatforms(supabase)).map(({ key }) => key));
    if (request.data.slots.some((slot) => slot.platforms.some((key) => !platforms.has(key)))) return { error: "Площадка недоступна." };
    // Older clients do not know about targets. Preserve them when the client
    // left the platform set untouched; do not resurrect targets for a slot
    // whose platform set was deliberately changed.
    const current = await readScheduleTemplate(supabase, id);
    const slots = preserveSlotTargets(request.data.slots, current.slots);
    const validated = templateSchema.safeParse(slots);
    if (!validated.success) return { error: "Способы публикации несовместимы с форматом или площадками слота." };
    const next = request.data.revision + 1;
    const { data, error } = await supabase.from("workspaces").update({ schedule_template: validated.data, schedule_revision: next })
      .eq("id", id).eq("owner_id", userId).eq("schedule_revision", request.data.revision).select("schedule_revision").maybeSingle();
    if (error) return { error: "Не удалось сохранить шаблон." };
    if (!data) return { error: conflict };
    revalidatePath("/schedule");
    return { revision: next };
  } catch { return { error: "Не удалось сохранить шаблон." }; }
}

export async function moveScheduleEntry(userId: string, input: unknown): Promise<{ data: Publication } | { error: string }> {
  const request = moveSchema.safeParse(input);
  if (!request.success) return { error: "Выберите слот или резерв." };
  const supabase = await clientFor(userId);
  if (!supabase) return { error: "Войдите снова." };
  const { id, revision, templateRevision, target } = request.data;
  try {
    const { id: workspace, today } = await publicationWorkspace(supabase, userId);
    if (!workspace) return { error: "Рабочая область недоступна." };
    if (target && isPastPublicationDate(target.date, today)) return { error: "Прошедшие дни закрыты для планирования." };
    const current = await supabase.from("publications").select(joinedFields).eq("workspace_id", workspace)
      .eq("id", id).eq("revision", revision).in("status", ["reserve", "scheduled"]).maybeSingle<PublicationEntry>();
    if (current.error || !current.data) return { error: conflict };
    let time: string | null = null;
    if (target) {
      const template = await readScheduleTemplate(supabase, workspace);
      if (template.revision !== templateRevision) return { error: conflict };
      const slot = template.slots.find((candidate) => candidate.id === target.slot);
      if (!slot || !fitsSlot(slot, target.date, current.data.material.format, current.data.platform_key,
        current.data.publication_method ?? null)) {
        return { error: "Слот не подходит по формату, площадке, способу публикации или дню недели." };
      }
      if (await isSlotPositionOccupied(supabase, {
        workspace, date: target.date, slot: target.slot,
        platform: current.data.platform_key, excludeId: id,
      })) {
        return { error: occupiedSlotMessage };
      }
      time = slot.time;
    }
    const result = await supabase.from("publications").update({
      status: target ? "scheduled" : "reserve", scheduled_on: target?.date ?? null,
      schedule_slot: target?.slot ?? null, scheduled_time: time, revision: revision + 1, updated_at: new Date().toISOString(),
    }).eq("workspace_id", workspace).eq("id", id).eq("revision", revision).in("status", ["reserve", "scheduled"])
      .select(publicationFields).maybeSingle<Publication>();
    if (result.error?.code === "23505") {
      const occupied = target ? await isSlotPositionOccupied(supabase, {
        workspace, date: target.date, slot: target.slot,
        platform: current.data.platform_key, excludeId: id,
      }) : false;
      return { error: occupied ? occupiedSlotMessage : "Для этой площадки слот уже занят." };
    }
    if (result.error || !result.data) return { error: conflict };
    revalidatePath("/");
    revalidatePath("/schedule");
    revalidatePath(`/studio/${result.data.item_id}`);
    return { data: result.data };
  } catch { return { error: "Не удалось перенести выпуск." }; }
}

/**
 * Atomic group assignment/return for one material. All checks and updates run
 * in the move_publication_group PostgreSQL function; the server action only
 * validates the request shape and maps structured errors.
 */
export async function movePublicationGroup(userId: string, input: unknown): Promise<GroupMoveResult> {
  const request = groupMoveRequestSchema.safeParse(input);
  if (!request.success) return { error: { code: "invalid", message: "Выберите выпуски и корректный слот." } };
  const supabase = await clientFor(userId);
  if (!supabase) return { error: { code: "access", message: "Войдите снова." } };
  try {
    const { data, error } = await supabase.rpc("move_publication_group", { payload: request.data });
    if (error) return { error: groupMoveError(error) };
    const publications = Array.isArray(data) ? data as Publication[] : [];
    if (publications.length !== request.data.publications.length) {
      // Never update a part of the group on the client: an incomplete response
      // is a revision conflict, not a successful partial move.
      return { error: { code: "release_changed", message: "Выпуск изменился в другой вкладке. Обновите график." } };
    }
    revalidatePath("/");
    revalidatePath("/schedule");
    for (const itemId of new Set(publications.map((publication) => publication.item_id))) {
      revalidatePath(`/studio/${itemId}`);
    }
    return { data: publications };
  } catch {
    return { error: { code: "conflict", message: "Не удалось назначить группу. Попробуйте ещё раз." } };
  }
}

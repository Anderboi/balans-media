"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { calendarDate, shiftDate, weekStart, type Publication } from "@/lib/publications";
import { groupMoveError, groupMoveRequestSchema, type GroupMoveResult } from "@/lib/publication-group";
import { preserveSlotTargets, slotId, templateSchema, type ScheduleSlot } from "@/lib/schedule-template";
import { planScheduleAutofill, type AutofillPreview } from "@/lib/schedule-autofill";
import { publicationFields, publicationWorkspace, readPublicationEntries, readScheduleTemplate } from "@/lib/supabase/publications";
import { clientFor } from "@/lib/supabase/server";
import { readPlatforms } from "@/lib/supabase/studio";

const revision = z.number().int().min(0).max(2_147_483_646);
const pinSchema = z.strictObject({ id: z.uuid(), revision, pinned: z.boolean() });
const moveSchema = z.object({
  id: z.uuid(), revision, templateRevision: revision,
  target: z.object({ date: calendarDate, slot: slotId }).nullable(),
});
const saveTemplateSchema = z.object({ revision, startsOn: calendarDate, slots: templateSchema });
const conflict = "Данные изменились в другой вкладке. Обновите график.";
const removeReserveSchema = z.object({ id: z.uuid(), revision, itemId: z.uuid() });
const readyVideoSchema = z.strictObject({
  id: z.uuid(),
  title: z.string().trim().min(1).max(160),
  date: calendarDate,
  slot: slotId,
  templateRevision: revision,
  platforms: z.array(z.string().regex(/^[a-z][a-z0-9_]{0,47}$/)).min(1).max(20)
    .refine((platforms) => new Set(platforms).size === platforms.length),
});

const scheduledMaterialSchema = readyVideoSchema.extend({ description: z.string().trim().max(2000) });

const autofillWeek = calendarDate.refine((day) => weekStart(day) === day);
const autofillRequest = z.strictObject({
  week: autofillWeek,
  templateRevision: revision,
  dailyLimit: z.number().int().min(0).max(10).optional(),
  revisions: z.array(revision).min(1).max(4).optional(), missed: z.boolean().optional(),
  assignments: z.array(z.strictObject({ id: z.uuid(), revision, date: calendarDate, slot: slotId,
    from_date: calendarDate.optional(), from_slot: slotId.optional() })).min(1).max(800)
    .refine((items) => new Set(items.map(({ id }) => id)).size === items.length),
});

export async function previewScheduleAutofill(userId: string, input: unknown, redistribute = false, weeks = 1, missed = false, dailyLimit = 0): Promise<{ data: AutofillPreview } | { error: string }> {
  const week = autofillWeek.safeParse(input);
  if (!week.success || !Number.isInteger(dailyLimit) || dailyLimit < 0 || dailyLimit > 10 || ![1, 2, 4].includes(weeks) || typeof missed !== "boolean") return { error: "Откройте неделю, для которой нужен пересчёт." };
  const client = await clientFor(userId);
  if (!client) return { error: "Войдите снова." };
  try {
    const { id, today } = await publicationWorkspace(client, userId);
    if (!id) return { error: "Рабочая область недоступна." };
    const [templates, entries] = await Promise.all([
      Promise.all(Array.from({ length: weeks }, (_, index) => readScheduleTemplate(client, id, shiftDate(week.data, index * 7)))),
      readPublicationEntries(client, id, { kind: "schedule", from: week.data, to: shiftDate(week.data, weeks * 7 - 1), includeEarlier: missed }),
    ]);
    const plan = planScheduleAutofill(week.data, today, templates[0].slots, entries, redistribute === true && !missed,
      templates.slice(1).map((template) => template.slots), missed, dailyLimit);
    return { data: { ...plan, templateRevision: templates[0].revision, revisions: templates.map(({ revision }) => revision) } };
  } catch {
    return { error: "Не удалось подготовить предложения. Повторите попытку." };
  }
}

export async function applyScheduleAutofill(userId: string, input: unknown): Promise<GroupMoveResult> {
  const request = autofillRequest.safeParse(input);
  if (!request.success) return { error: { code: "invalid", message: "Обновите предпросмотр пересчёта." } };
  const client = await clientFor(userId);
  if (!client) return { error: { code: "access", message: "Войдите снова." } };
  const { week, templateRevision, assignments, revisions, missed, dailyLimit } = request.data;
  const unavailable = "Не удалось подтвердить применение пересчёта. Проверьте график или повторите попытку.";
  try {
    const { data, error } = dailyLimit || missed || (revisions && revisions.length > 1)
      ? await client.rpc("apply_schedule_range", {
        week_start: week, template_revisions: revisions ?? [templateRevision], assignments, missed: Boolean(missed), daily_limit: dailyLimit ?? 0,
      }) : await client.rpc("apply_schedule_autofill", {
      week_start: week, template_revision: templateRevision, assignments,
    });
    if (error) {
      if (error.message === "daily_limit") return { error: { code: "release_changed", message: "Дневной лимит исчерпан. Обновите предложения." } };
      const issue = groupMoveError(error);
      if (issue.code === "rpc_unavailable") {
        return { error: { code: issue.code, message: "Применение пересчёта станет доступно после обновления базы." } };
      }
      return { error: issue.code === "conflict" ? { code: "conflict", message: unavailable } : issue };
    }
    if (!Array.isArray(data) || data.length !== assignments.length) {
      return { error: { code: "conflict", message: unavailable } };
    }
    const saved = data as Publication[];
    revalidatePath("/");
    revalidatePath("/schedule");
    revalidatePath("/studio");
    for (const itemId of new Set(saved.map(({ item_id }) => item_id))) revalidatePath(`/studio/${itemId}`);
    return { data: saved };
  } catch {
    return { error: { code: "conflict", message: unavailable } };
  }
}

export type AutofillEvent = {
  id: string;
  created_at: string;
  reverses: string | null;
  releases: {
    id: string; title: string; platform: string; method: Publication["publication_method"];
    date: string; time: string; origin?: { date: string; time: string };
  }[] | null;
};

export async function readAutofillHistory(userId: string, input: unknown): Promise<{ data: AutofillEvent[] } | { error: string }> {
  const week = autofillWeek.safeParse(input);
  if (!week.success) return { error: "Выберите неделю." };
  const client = await clientFor(userId);
  if (!client) return { error: "Войдите снова." };
  const unavailable = "Не удалось открыть историю. Попробуйте ещё раз.";
  try {
    const { id } = await publicationWorkspace(client, userId);
    if (!id) return { error: "Рабочая область недоступна." };
    const { data, error } = await client.from("schedule_autofill_history")
      .select("id,created_at,reverses,releases").eq("workspace_id", id).eq("week_start", week.data)
      .order("seq", { ascending: false }).limit(20).returns<AutofillEvent[]>();
    if (error) return { error: ["PGRST205", "42P01"].includes(error.code)
      ? "История станет доступна после обновления базы." : unavailable };
    return { data };
  } catch {
    return { error: unavailable };
  }
}

const undoReasons = new Map([
  ["origin_occupied", "прежнее место уже занято"],
  ["published", "выпуск уже опубликован"],
  ["reserve", "выпуск уже вернули в резерв"],
  ["pinned", "выпуск закреплён"],
  ["moved", "выпуск перенесён"],
  ["missing", "выпуск удалён"],
  ["changed", "выпуск изменён после пересчёта"],
]);

export async function undoScheduleAutofill(userId: string, input: unknown): Promise<
  { data: Publication[] } | { error: string; releaseId?: string }
> {
  const request = z.strictObject({ week: autofillWeek, id: z.uuid() }).safeParse(input);
  if (!request.success) return { error: "Откройте историю заново." };
  const client = await clientFor(userId);
  if (!client) return { error: "Войдите снова." };
  const unknown = "Не удалось подтвердить отмену. Обновите график и проверьте историю.";
  try {
    const { data, error } = await client.rpc("undo_schedule_autofill", {
      target_week: request.data.week, batch_id: request.data.id,
    });
    if (error) {
      const reason = undoReasons.get(error.message);
      if (reason) return { error: reason, releaseId: error.details };
      if (error.message === "template_changed") return { error: "Шаблон недели изменился. Восстановить прежние места нельзя." };
      return { error: error.message === "history_changed" ? "История изменилась. Откройте её заново." : unknown };
    }
    if (!Array.isArray(data) || !data.length) return { error: unknown };
    const saved = data as Publication[];
    revalidatePath("/");
    revalidatePath("/schedule");
    revalidatePath("/studio");
    for (const itemId of new Set(saved.map(({ item_id }) => item_id))) revalidatePath(`/studio/${itemId}`);
    return { data: saved };
  } catch {
    return { error: unknown };
  }
}

export async function createScheduledMaterial(userId: string, input: unknown): Promise<{ itemId: string } | { error: string }> {
  const request = scheduledMaterialSchema.safeParse(input);
  if (!request.success) return { error: "Проверьте название, описание и площадки." };
  try {
    const client = await clientFor(userId);
    if (!client) return { error: "Сеанс изменился. Войдите снова." };
    const { id, title, description, date, slot, templateRevision, platforms } = request.data;
    const { data, error } = await client.rpc("create_scheduled_material", {
      request_id: id, material_title: title, material_note: description, slot_date: date,
      slot_key: slot, template_version: templateRevision, platform_keys: platforms,
    });
    if (error?.message === "request_conflict") return { error: conflict };
    if (error) {
      const result = groupMoveError(error);
      return { error: result.code === "rpc_unavailable" ? "Быстрое добавление станет доступно после обновления базы."
        : result.code === "conflict" ? "Не удалось назначить материал. Попробуйте ещё раз." : result.message };
    }
    if (data !== id) return { error: "Не удалось подтвердить назначение. Повторите отправку с теми же данными." };
    for (const path of ["/", "/schedule", "/studio"]) revalidatePath(path);
    return { itemId: id };
  } catch {
    return { error: "Не удалось подтвердить назначение. Повторите отправку с теми же данными." };
  }
}

export async function scheduleReadyVideo(userId: string, input: unknown): Promise<{ itemId: string } | { error: string }> {
  const request = readyVideoSchema.safeParse(input);
  if (!request.success) return { error: "Проверьте название ролика и выбранные площадки." };
  const client = await clientFor(userId);
  if (!client) return { error: "Войдите снова." };
  const { id, title, date, slot, templateRevision, platforms } = request.data;
  const { data, error } = await client.rpc("schedule_ready_video", {
    request_id: id, video_title: title, slot_date: date, slot_id: slot,
    template_revision: templateRevision, platform_keys: platforms,
  });
  if (error?.message === "request_conflict") return { error: conflict };
  if (error) {
    const result = groupMoveError(error);
    if (result.code === "rpc_unavailable") {
      return { error: "Добавление готового ролика из слота станет доступно после обновления базы." };
    }
    return { error: result.code === "conflict" ? "Не удалось назначить ролик. Попробуйте ещё раз." : result.message };
  }
  if (data !== id) return { error: "Не удалось подтвердить назначение ролика." };
  for (const path of ["/", "/schedule", "/studio"]) revalidatePath(path);
  return { itemId: id };
}

export async function setPublicationPin(userId: string, input: unknown): Promise<{ data: Publication } | { error: string }> {
  const request = pinSchema.safeParse(input);
  if (!request.success) return { error: "Выберите назначенный выпуск." };
  const client = await clientFor(userId);
  if (!client) return { error: "Войдите снова." };
  const { id, revision, pinned } = request.data;
  const unavailable = "Не удалось изменить закрепление выпуска.";
  try {
    const { id: workspace } = await publicationWorkspace(client, userId);
    if (!workspace) return { error: "Рабочая область недоступна." };
    const { data, error } = await client.from("publications")
      .update({ is_pinned: pinned, revision: revision + 1, updated_at: new Date().toISOString() })
      .eq("workspace_id", workspace).eq("id", id).eq("status", "scheduled").eq("revision", revision)
      .select(publicationFields + ",is_pinned").maybeSingle<Publication>();
    if (error && ["42703", "PGRST204"].includes(error.code)) {
      return { error: "Закрепление станет доступно после обновления базы." };
    }
    if (error) return { error: unavailable };
    if (!data) return { error: conflict };
    revalidatePath("/schedule");
    revalidatePath("/");
    revalidatePath("/studio/" + data.item_id);
    return { data };
  } catch {
    return { error: unavailable };
  }
}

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
    revalidatePath("/studio");
    return { removed: true };
  } catch { return { error: unavailable }; }
}

export async function saveScheduleTemplate(userId: string, input: unknown): Promise<{ revision: number; slots: ScheduleSlot[] } | { error: string }> {
  const request = saveTemplateSchema.safeParse(input);
  if (!request.success) return { error: "Укажите название, время и хотя бы одну площадку для каждого слота." };
  const supabase = await clientFor(userId);
  if (!supabase) return { error: "Войдите снова." };
  try {
    const { id, today } = await publicationWorkspace(supabase, userId);
    if (!id) return { error: "Рабочая область недоступна." };
    const { startsOn } = request.data;
    if (startsOn <= today || weekStart(startsOn) !== startsOn) return { error: "Выберите понедельник будущей недели." };
    const platforms = new Set((await readPlatforms(supabase)).map(({ key }) => key));
    if (request.data.slots.some((slot) => slot.platforms.some((key) => !platforms.has(key)))) return { error: "Площадка недоступна." };
    // Older clients do not know about targets. Preserve them when the client
    // left the platform set untouched; do not resurrect targets for a slot
    // whose platform set was deliberately changed.
    const current = await readScheduleTemplate(supabase, id, startsOn);
    const slots = preserveSlotTargets(request.data.slots, current.slots);
    const validated = templateSchema.safeParse(slots);
    if (!validated.success) return { error: "Способы публикации несовместимы с форматом или площадками слота." };
    const { data, error } = await supabase.rpc("save_schedule_template_version", {
      starts_on: startsOn, expected_revision: request.data.revision, template_slots: validated.data,
    });
    if (error?.code === "PT412") return { error: conflict };
    if (error?.message === "invalid_template") return { error: "Проверьте поля и общий объём описаний в шаблоне." };
    if (error?.message === "future_week_required") return { error: "Выберите понедельник будущей недели." };
    if (error && ["PGRST202", "42883"].includes(error.code)) {
      return { error: "Сохранение версий станет доступно после обновления базы." };
    }
    if (error || typeof data !== "number") return { error: "Не удалось сохранить шаблон." };
    revalidatePath("/schedule");
    return { revision: data, slots: validated.data };
  } catch { return { error: "Не удалось сохранить шаблон." }; }
}

export async function moveScheduleEntry(userId: string, input: unknown): Promise<{ data: Publication } | { error: string }> {
  const request = moveSchema.safeParse(input);
  if (!request.success) return { error: "Выберите слот или резерв." };
  const { id, revision, templateRevision, target } = request.data;
  const result = await movePublicationGroup(userId, { publications: [{ id, revision }], target, templateRevision });
  if ("error" in result) return { error: result.error.message };
  return { data: result.data[0] };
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
    revalidatePath("/studio");
    for (const itemId of new Set(publications.map((publication) => publication.item_id))) {
      revalidatePath(`/studio/${itemId}`);
    }
    return { data: publications };
  } catch {
    return { error: { code: "conflict", message: "Не удалось назначить группу. Попробуйте ещё раз." } };
  }
}

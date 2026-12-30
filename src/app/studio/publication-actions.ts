"use server";

import { revalidatePath } from "next/cache";
import { isPastPublicationDate, publicationRequest, scheduledPublicationRequest, type Publication } from "@/lib/publications";
import { isPublicationMethodCompatible, publicationMethodDefinition } from "@/lib/publication-methods";
import { occupiedSlotMessage } from "@/lib/schedule-slot-occupancy";
import { fitsSlot, slotTargets } from "@/lib/schedule-template";
import { isSlotPositionOccupied, publicationFields, publicationWorkspace, readScheduleTemplate } from "@/lib/supabase/publications";
import { clientFor } from "@/lib/supabase/server";
import type { Format } from "@/lib/studio";

const conflict = "Выпуск изменился в другой вкладке. Обновите страницу и повторите.";
const unavailable = "Не удалось сохранить выпуск. Проверьте, что версия площадки сохранена.";

export async function markScheduledPublished(userId: string, input: unknown): Promise<{ data: Publication[] } | { error: string }> {
  const parsed = scheduledPublicationRequest.safeParse(input);
  if (!parsed.success) return { error: "Проверьте дату, выбранные площадки и формат ссылок HTTPS." };
  const supabase = await clientFor(userId);
  if (!supabase) return { error: "Сеанс изменился. Войдите снова." };
  const { itemId, planned, slot, date, releases } = parsed.data;
  try {
    const { id, today } = await publicationWorkspace(supabase, userId);
    if (!id) return { error: unavailable };
    if (date > today) return { error: "Фактическая дата ещё не наступила." };
    const { data, error } = await supabase.rpc("mark_scheduled_published", {
      target_workspace: id, target_item: itemId, plan_day: planned, slot_key: slot, actual_day: date, releases,
    }).select(publicationFields + ",is_pinned").returns<Publication[]>();
    if (error?.code === "P0001") return { error: conflict };
    if (error || data?.length !== releases.length) return { error: "Не удалось подтвердить публикацию. Обновите график и проверьте статусы." };
    revalidatePublications(itemId);
    return { data: data.map(row => ({ ...row, platform_deferred: false })) };
  } catch {
    return { error: "Не удалось подтвердить публикацию. Обновите график и проверьте статусы." };
  }
}

function revalidatePublications(itemId: string) {
  revalidatePath("/");
  revalidatePath("/schedule");
  revalidatePath("/archive");
  revalidatePath("/studio");
  revalidatePath(`/studio/${itemId}`);
}

export async function savePublication(userId: string, input: unknown): Promise<{ data: Publication } | { error: string }> {
  const parsed = publicationRequest.safeParse(input);
  if (!parsed.success) return { error: "Проверьте дату. Если указана ссылка, она должна начинаться с https://." };
  const supabase = await clientFor(userId);
  if (!supabase) return { error: "Сеанс изменился. Войдите снова." };

  const request = parsed.data;
  try {
    const { id: workspace, today } = await publicationWorkspace(supabase, userId);
    if (!workspace) return { error: unavailable };
    if (request.kind === "plan" && isPastPublicationDate(request.date, today)) return { error: "Прошедшие дни закрыты для планирования." };
    if (request.kind === "publish" && request.date > today) return { error: "Фактическая дата ещё не наступила." };
    const columns = request.kind === "deferred" || (request.kind === "plan" && request.platformDeferred !== undefined)
      ? publicationFields + ",platform_deferred" : publicationFields;
    if (request.kind === "deferred") {
      const result = await supabase.from("publications").update({
        platform_deferred: request.enabled, revision: request.revision + 1, updated_at: new Date().toISOString(),
      }).eq("workspace_id", workspace).eq("item_id", request.itemId).eq("id", request.id)
        .eq("platform_key", request.platformKey).eq("revision", request.revision).eq("status", "scheduled")
        .select(columns).maybeSingle<Publication>();
      if (result.error) return { error: unavailable };
      if (!result.data) return { error: conflict };
      revalidatePublications(request.itemId);
      return { data: result.data };
    }
    const method = request.kind === "publish" ? undefined : request.publicationMethod;
    const match = () => supabase.from("publications").select(columns)
      .eq("workspace_id", workspace).eq("id", request.id)
      .eq("item_id", request.itemId).eq("platform_key", request.platformKey)
      .maybeSingle<Publication>();
    if (method) {
      const material = await supabase.from("content_items").select("format")
        .eq("workspace_id", workspace).eq("id", request.itemId).maybeSingle<{ format: Format }>();
      if (!material.data) return { error: unavailable };
      if (!isPublicationMethodCompatible(request.platformKey, method, material.data.format)) {
        return { error: "Способ публикации несовместим с форматом материала и площадкой." };
      }
      if (request.kind === "method") {
        const current = await match();
        if (current.error) return { error: unavailable };
        const entry = current.data;
        if (!entry || entry.status === "published") return { error: conflict };
        const alreadySaved = entry.publication_method === method &&
          (entry.revision === request.revision || entry.revision === request.revision + 1);
        if (alreadySaved) return { data: entry };
        if (entry.revision !== request.revision) return { error: conflict };
        if (entry.schedule_slot && entry.scheduled_on) {
          const { slots } = await readScheduleTemplate(supabase, workspace, entry.scheduled_on);
          const slot = slots.find(({ id }) => id === entry.schedule_slot);
          const expected = slot && slotTargets(slot).find(({ platformKey }) => platformKey === request.platformKey)?.method;
          if (slot && expected && expected !== method &&
            fitsSlot(slot, entry.scheduled_on, material.data.format, request.platformKey, expected)) {
            const label = publicationMethodDefinition(request.platformKey, expected)?.label;
            return { error: `Для текущего слота выберите «${label}». Для другого способа выберите другой слот или верните выпуск в резерв.` };
          }
        }
        const updated = await supabase.from("publications").update({
          publication_method: method, revision: request.revision + 1, updated_at: new Date().toISOString(),
        }).eq("workspace_id", workspace).eq("id", request.id).eq("item_id", request.itemId)
          .eq("platform_key", request.platformKey).eq("revision", request.revision).in("status", ["reserve", "scheduled"])
          .select(columns).maybeSingle<Publication>();
        if (updated.error?.code === "23505") return { error: "У материала уже есть активный выпуск с этим способом публикации." };
        if (updated.error) return { error: unavailable };
        if (!updated.data) return { error: conflict };
        revalidatePath("/");
        revalidatePath("/schedule");
        revalidatePath("/studio");
        revalidatePath(`/studio/${request.itemId}`);
        return { data: updated.data };
      }
    }
    if (request.kind === "method") return { error: unavailable };
    const fields = request.kind === "publish" ? {
      status: "published", published_on: request.date, published_url: request.url,
    } : {
      status: request.date ? "scheduled" : "reserve", scheduled_on: request.date,
      ...(request.platformDeferred === undefined ? {} : { platform_deferred: request.platformDeferred }),
      ...(request.publicationMethod !== undefined ? { publication_method: request.publicationMethod } : {}),
    };

    const keepsSlot = request.kind === "plan" && request.revision !== null && request.date &&
      request.publicationMethod === undefined && (await match()).data?.scheduled_on === request.date;
    const result = request.revision === null
      ? await supabase.from("publications").insert({
        id: request.id, workspace_id: workspace, item_id: request.itemId, platform_key: request.platformKey, ...fields,
      }).select(columns).maybeSingle<Publication>()
      : await supabase.from("publications").update({
        ...fields, ...(request.kind === "plan" && !keepsSlot ? { schedule_slot: null, scheduled_time: null } : {}),
        revision: request.revision + 1, updated_at: new Date().toISOString(),
      }).eq("workspace_id", workspace).eq("id", request.id).eq("item_id", request.itemId)
        .eq("platform_key", request.platformKey).eq("revision", request.revision).neq("status", "published")
        .select(columns).maybeSingle<Publication>();

    if (result.error?.code === "23505" && request.kind === "publish") {
      const currentRow = (await match()).data;
      const occupied = currentRow?.schedule_slot && currentRow.scheduled_on
        ? await isSlotPositionOccupied(supabase, {
          workspace, date: currentRow.scheduled_on, slot: currentRow.schedule_slot,
          platform: currentRow.platform_key, excludeId: currentRow.id,
        })
        : false;
      return { error: occupied ? occupiedSlotMessage : conflict };
    }
    if (result.error && result.error.code !== "23505") return { error: unavailable };
    const saved = result.data ?? (await match()).data;
    if (!saved && request.kind === "plan" && result.error?.code === "23505") {
      return { error: "У материала уже есть активный выпуск с этим способом публикации. Обновите материал." };
    }
    if (!saved || saved.status !== fields.status || (request.kind === "plan"
      ? saved.scheduled_on !== request.date ||
        (request.platformDeferred !== undefined && saved.platform_deferred !== request.platformDeferred) || (method !== undefined && (saved.publication_method ?? null) !== method)
      : saved.published_on !== request.date || saved.published_url !== request.url)) return { error: conflict };

    revalidatePublications(request.itemId);
    return { data: saved };
  } catch {
    return { error: unavailable };
  }
}

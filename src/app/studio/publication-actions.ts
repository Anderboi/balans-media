"use server";

import { revalidatePath } from "next/cache";
import { isPastPublicationDate, publicationRequest, type Publication } from "@/lib/publications";
import { isPublicationMethodCompatible } from "@/lib/publication-methods";
import { occupiedSlotMessage } from "@/lib/schedule-slot-occupancy";
import { isSlotPositionOccupied, publicationFields, publicationWorkspace } from "@/lib/supabase/publications";
import { clientFor } from "@/lib/supabase/server";
import type { Format } from "@/lib/studio";

const conflict = "Выпуск изменился в другой вкладке. Обновите страницу и повторите.";
const unavailable = "Не удалось сохранить выпуск. Проверьте, что версия площадки сохранена.";

export async function savePublication(userId: string, input: unknown): Promise<{ data: Publication } | { error: string }> {
  const parsed = publicationRequest.safeParse(input);
  if (!parsed.success) return { error: "Проверьте дату и HTTPS-ссылку на опубликованный пост." };
  const supabase = await clientFor(userId);
  if (!supabase) return { error: "Сеанс изменился. Войдите снова." };

  const request = parsed.data;
  try {
    const { id: workspace, today } = await publicationWorkspace(supabase, userId);
    if (!workspace) return { error: unavailable };
    if (request.kind === "plan" && isPastPublicationDate(request.date, today)) return { error: "Прошедшие дни закрыты для планирования." };
    if (request.kind === "publish" && request.date > today) return { error: "Фактическая дата ещё не наступила." };
    if (request.kind === "plan" && request.publicationMethod) {
      const material = await supabase.from("content_items").select("format")
        .eq("workspace_id", workspace).eq("id", request.itemId).maybeSingle<{ format: Format }>();
      if (!material.data) return { error: unavailable };
      if (!isPublicationMethodCompatible(request.platformKey, request.publicationMethod, material.data.format)) {
        return { error: "Способ публикации несовместим с форматом материала и площадкой." };
      }
    }
    const match = () => supabase.from("publications").select(publicationFields)
      .eq("workspace_id", workspace).eq("id", request.id)
      .eq("item_id", request.itemId).eq("platform_key", request.platformKey)
      .maybeSingle<Publication>();
    const fields = request.kind === "publish" ? {
      status: "published", published_on: request.date, published_url: request.url,
    } : {
      status: request.date ? "scheduled" : "reserve", scheduled_on: request.date,
      ...(request.publicationMethod !== undefined ? { publication_method: request.publicationMethod } : {}),
    };

    const result = request.revision === null
      ? await supabase.from("publications").insert({
        id: request.id, workspace_id: workspace, item_id: request.itemId, platform_key: request.platformKey, ...fields,
      }).select(publicationFields).maybeSingle<Publication>()
      : await supabase.from("publications").update({
        ...fields, ...(request.kind === "plan" ? { schedule_slot: null, scheduled_time: null } : {}),
        revision: request.revision + 1, updated_at: new Date().toISOString(),
      }).eq("workspace_id", workspace).eq("id", request.id).eq("item_id", request.itemId)
        .eq("platform_key", request.platformKey).eq("revision", request.revision).neq("status", "published")
        .select(publicationFields).maybeSingle<Publication>();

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
    if (!saved || saved.status !== fields.status || (request.kind === "plan"
      ? saved.scheduled_on !== request.date
      : saved.published_on !== request.date || saved.published_url !== request.url)) return { error: conflict };

    revalidatePath("/");
    revalidatePath("/schedule");
    revalidatePath("/archive");
    return { data: saved };
  } catch {
    return { error: unavailable };
  }
}

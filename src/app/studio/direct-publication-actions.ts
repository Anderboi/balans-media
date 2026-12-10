"use server";

import { revalidatePath } from "next/cache";
import { directPublicationRequest } from "@/lib/direct-publication";
import { clientFor } from "@/lib/supabase/server";

const messages: Record<string, string> = {
  access_denied: "Рабочая область недоступна.",
  future_date: "Фактическая дата ещё не наступила.",
  invalid_url: "Проверьте ссылку на публикацию.",
  slot_incompatible: "Выбранная площадка или способ публикации не подходят.",
  position_occupied: "Позиция уже занята. Обновите график.",
  template_changed: "Шаблон изменился. Обновите график.",
  request_conflict: "Этот запрос уже использован для другого материала.",
};

export async function registerPublishedMaterial(userId: string, input: unknown): Promise<{ itemId: string } | { error: string }> {
  const request = directPublicationRequest.safeParse(input);
  if (!request.success) return { error: "Проверьте формат, площадки, ссылки и даты." };
  const client = await clientFor(userId);
  if (!client) return { error: "Войдите снова." };
  const { data, error } = await client.rpc("register_published_material", { payload: request.data });
  if (error || data !== request.data.requestId) {
    return { error: messages[error?.message ?? ""] ?? "Не удалось зарегистрировать публикацию." };
  }
  for (const path of ["/", "/schedule", "/archive", "/studio"]) revalidatePath(path);
  return { itemId: request.data.requestId };
}

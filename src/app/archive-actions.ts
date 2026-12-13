"use server";

import { revalidatePath } from "next/cache";
import { archiveCopy, archiveCorrection } from "@/lib/archive";
import { clientFor } from "@/lib/supabase/server";

export async function reuseMaterial(userId: string, input: unknown) {
  const request = archiveCopy.safeParse(input);
  if (!request.success) return { error: "Проверьте название, площадки и ссылку на исходник." };
  const { source, title, platforms, carouselUrl } = request.data;
  try {
    const client = await clientFor(userId);
    if (!client) return { error: "Сеанс изменился. Войдите снова." };
    const { data, error } = await client.rpc("reuse_archive_material", {
      source_item: source, new_title: title, selected_keys: platforms, carousel_url: carouselUrl,
    });
    if (error || typeof data !== "string") return { error: "Не удалось создать копию. Обновите архив и проверьте материал." };
    revalidatePath("/studio");
    revalidatePath("/");
    return { id: data };
  } catch { return { error: "Проверьте соединение и список черновиков Studio перед повторной попыткой." }; }
}

export async function correctPublication(userId: string, input: unknown) {
  const request = archiveCorrection.safeParse(input);
  if (!request.success) return { error: "Проверьте дату и ссылку. Допустимы только ссылки HTTPS." };
  const { id, revision, date, url } = request.data;
  try {
    const client = await clientFor(userId);
    if (!client) return { error: "Сеанс изменился. Войдите снова." };
    const { data, error } = await client.rpc("correct_archive_publication", {
      release_id: id, expected_revision: revision, actual_day: date, post_url: url,
    });
    if (error?.message === "invalid_archive_fact") return { error: "Проверьте ссылку и дату. Нельзя указать будущий день." };
    if (error) throw error;
    if (!data) return { error: "Запись изменилась. Обновите архив и повторите попытку." };
    revalidatePath("/archive");
    revalidatePath("/schedule");
    revalidatePath("/");
    revalidatePath("/studio/[id]", "page");
    return { ok: true };
  } catch { return { error: "Не удалось сохранить. Проверьте подключение и повторите попытку." }; }
}

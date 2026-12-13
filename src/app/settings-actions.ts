"use server";

import { revalidatePath } from "next/cache";
import { clientFor } from "@/lib/supabase/server";
import { ensureWorkspace } from "@/lib/supabase/ideas";
import { settingsSchema } from "@/lib/workspace-settings";

export async function saveSettings(user: string, revision: number, input: unknown) {
  const parsed = settingsSchema.safeParse(input);
  if (!parsed.success || !Number.isSafeInteger(revision) || revision < 0) return { error: "Проверьте настройки и названия категорий." };
  try {
    const client = await clientFor(user);
    if (!client) return { error: "Сеанс изменился. Войдите снова." };
    await ensureWorkspace(client, user);
    const { zone, ...prefs } = parsed.data;
    const { data, error } = await client.rpc("save_workspace_settings", {
      expected_revision: revision, zone_name: zone, prefs,
    });
    if (error) throw error;
    if (typeof data !== "number") return { error: "Настройки изменились в другой вкладке. Обновите страницу." };
    revalidatePath("/", "layout");
    return { revision: data };
  } catch { return { error: "Не удалось сохранить настройки. Проверьте подключение и повторите попытку." }; }
}

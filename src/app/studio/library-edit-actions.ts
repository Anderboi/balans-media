"use server";

import { revalidatePath } from "next/cache";
import { editLibraryItemSchema } from "@/lib/studio";
import { conflictMessage, saveFailureMessage, unexpectedMessage } from "@/lib/studio-save";
import { findWorkspace } from "@/lib/supabase/ideas";
import { clientFor } from "@/lib/supabase/server";

export async function editLibraryItem(userId: string, input: unknown) {
  const request = editLibraryItemSchema.safeParse(input);
  if (!request.success) return { error: "Проверьте название и выбранный пакет." };
  const change = request.data;
  try {
    const client = await clientFor(userId);
    const workspaceId = client && await findWorkspace(client, userId);
    if (!client || !workspaceId) return { error: "Рабочая область недоступна." };
    if (change.kind === "package" && change.packageId) {
      const pack = await client.from("content_packages").select("id")
        .eq("workspace_id", workspaceId).eq("id", change.packageId).maybeSingle();
      if (pack.error || !pack.data) return { error: "Пакет недоступен. Обновите список материалов." };
    }
    const update = client.from("content_items").update({
      ...(change.kind === "rename" ? { title: change.title } : { package_id: change.packageId }),
      revision: change.revision + 1,
      updated_at: new Date().toISOString(),
    }).eq("workspace_id", workspaceId).eq("id", change.id).eq("revision", change.revision);
    // Deleting a package can clear its foreign key without advancing the material revision.
    if (change.kind === "package") {
      if (change.previousPackageId) update.eq("package_id", change.previousPackageId);
      else update.is("package_id", null);
    }
    const { data, error } = await update.select("id").maybeSingle();
    if (error) return { error: saveFailureMessage(error) };
    if (!data) return { error: conflictMessage };
    for (const path of ["/", "/studio", "/studio/" + change.id, "/studio/" + change.id + "/montage", "/ideas", "/schedule", "/archive"]) {
      revalidatePath(path);
    }
    return { error: null };
  } catch {
    return { error: unexpectedMessage };
  }
}

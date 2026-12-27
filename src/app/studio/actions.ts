"use server";

import { revalidatePath } from "next/cache";
import { importArticleDocument, validateArticleDocument } from "@/lib/article-document";
import { folderName } from "@/lib/file-layout";
import { isPublicationMethodCompatible } from "@/lib/publication-methods";
import { readinessSchema, changePackageSchema, createItemSchema, createPackageSchema, documentFromNote, importMaterialSchema, removeMaterialSchema, removeVariantSchema, saveItemSchema, saveVariantSchema, type CarouselSlide } from "@/lib/studio";
import { conflictMessage, materialUpdateFields, saveFailureMessage, unexpectedMessage, validationErrorMessage } from "@/lib/studio-save";
import { ensureWorkspace, findWorkspace } from "@/lib/supabase/ideas";
import { clientFor } from "@/lib/supabase/server";
import { readSourceIdea } from "@/lib/supabase/studio";

const sessionError = "Сеанс изменился. Войдите снова.";
const saveError = "Не удалось сохранить изменения. Попробуйте ещё раз.";
const badInput = "Проверьте длину и формат полей.";
const readyVideoSchemaError = "Чтобы отметить ролик готовым без файла или ссылки, обновите базу приложения.";
const variantConflict = "Площадка изменилась в другой вкладке. Обновите материал.";

export async function removeStudioMaterial(userId: string, input: unknown) {
  const request = removeMaterialSchema.safeParse(input);
  if (!request.success) return { error: "Подтвердите удаление материала." };
  const supabase = await clientFor(userId);
  if (!supabase) return { error: sessionError };
  const { id, revision } = request.data;
  const unavailable = "Не удалось удалить материал. Попробуйте ещё раз.";
  try {
    const workspaceId = await findWorkspace(supabase, userId);
    if (!workspaceId) return { error: sessionError };
    const { data, error } = await supabase.from("content_items").delete().eq("workspace_id", workspaceId)
      .eq("id", id).eq("revision", revision).select("id").maybeSingle();
    if (error) return { error: unavailable };
    if (!data) {
      const current = await supabase.from("content_items").select("id").eq("workspace_id", workspaceId).eq("id", id).maybeSingle();
      if (current.error) return { error: unavailable };
      if (current.data) return { error: "Материал изменился в другой вкладке. Обновите Studio." };
    }
    for (const path of ["/", "/studio", `/studio/${id}`, `/studio/${id}/montage`, "/schedule", "/archive", "/ideas"]) {
      revalidatePath(path);
    }
    return { error: null };
  } catch { return { error: unavailable }; }
}

export async function createStudioPackage(userId: string, input: unknown) {
  const parsed = createPackageSchema.safeParse(input);
  if (!parsed.success) return { error: badInput };
  const supabase = await clientFor(userId);
  if (!supabase) return { error: sessionError };
  const { id, title, ideaId } = parsed.data;
  try {
    const workspaceId = await ensureWorkspace(supabase, userId);
    if (ideaId && !await readSourceIdea(supabase, workspaceId, ideaId)) return { error: "Исходная идея недоступна." };
    const { error } = await supabase.from("content_packages").upsert({
      id, title, workspace_id: workspaceId, idea_id: ideaId, folder_name: folderName(title, id),
    }, { onConflict: "workspace_id,id", ignoreDuplicates: true });
    return { error: error ? saveError : null };
  } catch {
    return { error: unexpectedMessage };
  }
}

export async function changeStudioPackage(userId: string, input: unknown) {
  const parsed = changePackageSchema.safeParse(input);
  if (!parsed.success) return { error: "Проверьте название или подтвердите удаление пакета." };
  const supabase = await clientFor(userId);
  if (!supabase) return { error: sessionError };
  const request = parsed.data;
  try {
    const workspaceId = await findWorkspace(supabase, userId);
    if (!workspaceId) return { error: sessionError };
    const packages = supabase.from("content_packages");
    const operation = request.kind === "rename" ? packages.update({ title: request.title }) : packages.delete();
    const { data, error } = await operation.eq("workspace_id", workspaceId)
      .eq("id", request.id).eq("title", request.previousTitle).select("id").maybeSingle();
    if (error) return { error: saveError };
    if (!data) {
      const current = await packages.select("title").eq("workspace_id", workspaceId).eq("id", request.id).maybeSingle();
      if (current.error) return { error: saveError };
      const alreadySaved = request.kind === "rename" ? current.data?.title === request.title : !current.data;
      if (!alreadySaved) return { error: "Пакет изменился в другой вкладке. Обновите Studio." };
    }
    revalidatePath("/studio");
    revalidatePath("/studio/[id]", "page");
    revalidatePath("/studio/[id]/montage", "page");
    return { error: null };
  } catch {
    return { error: saveError };
  }
}

export async function createStudioMaterial(userId: string, input: unknown) {
  const parsed = createItemSchema.safeParse(input);
  if (!parsed.success) return { error: "Проверьте название и ссылку или путь к материалу." };
  const supabase = await clientFor(userId);
  if (!supabase) return { error: sessionError };
  const { id, title, format, ideaId, packageId } = parsed.data;
  const sourceUrl = "sourceUrl" in parsed.data ? parsed.data.sourceUrl : null;
  const readiness = parsed.data.format === "video" && parsed.data.status ? parsed.data.status : sourceUrl ? "ready" : "draft";
  try {
    const workspaceId = await ensureWorkspace(supabase, userId);
    const idea = ideaId ? await readSourceIdea(supabase, workspaceId, ideaId) : null;
    if (ideaId && !idea) return { error: "Исходная идея недоступна." };
    const { error } = await supabase.from("content_items").upsert({
      id, title, format, workspace_id: workspaceId, package_id: packageId, idea_id: ideaId,
      status: readiness, source_url: sourceUrl,
      document: format === "article" ? documentFromNote(idea?.note ?? "") : null,
      text_body: format === "post" ? (idea?.note ?? "") : "",
    }, { onConflict: "workspace_id,id", ignoreDuplicates: true });
    if (format === "video" && readiness === "ready" && !sourceUrl &&
      error?.code === "23514" && error.message.includes("content_items_montage_payload_check")) {
      return { error: readyVideoSchemaError };
    }
    if (error) return { error: saveError };
    if (ideaId) revalidatePath("/ideas");
    revalidatePath("/");
    revalidatePath("/studio");
    return { error: null };
  } catch {
    return { error: saveError };
  }
}

export async function importStudioMaterial(userId: string, input: unknown) {
  const parsed = importMaterialSchema.safeParse(input);
  if (!parsed.success) return { error: "Проверьте название, исходник и площадки публикации." };
  const supabase = await clientFor(userId);
  if (!supabase) return { error: sessionError };

  const material = parsed.data;
  const methods = material.publicationMethods ?? {};
  for (const platform of material.platforms) {
    const method = methods[platform];
    if (method && !isPublicationMethodCompatible(platform, method, material.format)) {
      return { error: "Способ публикации несовместим с форматом материала и площадкой." };
    }
  }
  let document: ReturnType<typeof importArticleDocument> | { type: "carousel"; slides: CarouselSlide[] } | null = null;
  if (material.format === "article") {
    try {
      document = "sourceUrl" in material ? documentFromNote("") : importArticleDocument(material.text, material.markdown);
    } catch {
      return { error: "Не удалось импортировать статью. Проверьте структуру текста и HTTPS-ссылки на изображения." };
    }
  } else if ("slides" in material) {
    document = { type: "carousel", slides: material.slides };
  }

  try {
    const workspaceId = await ensureWorkspace(supabase, userId);
    if (material.ideaId && !await readSourceIdea(supabase, workspaceId, material.ideaId)) return { error: "Исходная идея недоступна." };
    const item = {
      id: material.id, title: material.title, status: material.status, format: material.format,
      workspace_id: workspaceId, package_id: material.packageId, idea_id: material.ideaId,
      source_url: "sourceUrl" in material ? material.sourceUrl : null,
      document, text_body: material.format === "post" ? material.text : "",
    };
    const methodValues = material.platforms.map((key) => methods[key] ?? null);
    const localVideoPath = "localVideoPath" in material ? material.localVideoPath : undefined;
    const reserveArgs = { item, platform_keys: material.platforms };
    const { error } = material.platforms.length
      ? await supabase.rpc("import_material_into_reserve", {
        ...reserveArgs,
        ...(localVideoPath || methodValues.some((method) => method !== null) ? { publication_methods: methodValues } : {}),
        ...(localVideoPath ? { video_path: localVideoPath } : {}),
      })
      : await supabase.from("content_items").upsert(
        { ...item, ...(localVideoPath ? { local_video_path: localVideoPath } : {}) },
        { onConflict: "workspace_id,id", ignoreDuplicates: true },
      );
    if (error) {
      if (localVideoPath && ["PGRST202", "PGRST204", "42703"].includes(error.code)) {
        return { error: "Импорт файлов с компьютера станет доступен после обновления базы." };
      }
      return { error: saveError };
    }
    revalidatePath("/studio");
    if (material.ideaId) revalidatePath("/ideas");
    if (material.platforms.length) {
      revalidatePath("/");
      revalidatePath("/schedule");
    }
    return { error: null };
  } catch {
    return { error: saveError };
  }
}

export async function setStudioReadiness(userId: string, input: unknown) {
  const request = readinessSchema.safeParse(input);
  if (!request.success) return { error: badInput };
  const { id, status, revision } = request.data;
  const client = await clientFor(userId);
  if (!client) return { error: sessionError };
  try {
    const workspaceId = await findWorkspace(client, userId);
    if (!workspaceId) return { error: sessionError };
    const { data, error } = await client.from("content_items")
      .update({ status, revision: revision + 1, updated_at: new Date().toISOString() })
      .eq("workspace_id", workspaceId).eq("id", id).eq("revision", revision)
      .select("revision").maybeSingle();
    if (error) return { error: saveFailureMessage(error) };
    if (!data) return { error: "Готовность не сохранена. Материал изменился. Скопируйте несохранённый текст и обновите страницу." };
    for (const path of ["/", "/studio", "/studio/" + id, "/schedule"]) revalidatePath(path);
    return { revision: data.revision as number };
  } catch { return { error: unexpectedMessage }; }
}

export async function saveStudioMaterial(userId: string, input: unknown) {
  const parsed = saveItemSchema.safeParse(input);
  if (!parsed.success) return { error: validationErrorMessage(parsed.error) };
  const supabase = await clientFor(userId);
  if (!supabase) return { error: sessionError };
  const material = parsed.data;

  if (material.format === "article") {
    try {
      validateArticleDocument(material.document);
    } catch {
      return { error: "Не удалось прочитать структуру статьи." };
    }
  }

  try {
    const workspaceId = await findWorkspace(supabase, userId);
    if (!workspaceId) return { error: sessionError };
    const { data, error } = await supabase.from("content_items").update({
      ...materialUpdateFields(material),
      revision: material.revision + 1,
      updated_at: new Date().toISOString(),
    }).eq("workspace_id", workspaceId).eq("id", material.id)
      .eq("format", material.format).eq("revision", material.revision).select("idea_id").maybeSingle();
    if (material.format === "video" && material.status === "ready" && !material.sourceUrl &&
      error?.code === "23514" && error.message.includes("content_items_montage_payload_check")) {
      return { error: readyVideoSchemaError };
    }
    if (error) return { error: saveFailureMessage(error) };
    if (data?.idea_id) revalidatePath("/ideas");
    return data ? { error: null } : { error: conflictMessage };
  } catch {
    return { error: unexpectedMessage };
  }
}

export async function removeStudioVariant(userId: string, input: unknown) {
  const parsed = removeVariantSchema.safeParse(input);
  if (!parsed.success) return { error: "Подтвердите удаление площадки." };
  const supabase = await clientFor(userId);
  if (!supabase) return { error: sessionError };
  const { itemId, platform, revision, createdAt } = parsed.data;
  const unavailable = "Не удалось удалить площадку. Попробуйте ещё раз.";
  try {
    const { data, error } = await supabase.rpc("delete_studio_platform", {
      material_id: itemId, selected_platform: platform, expected_revision: revision, expected_created_at: createdAt,
    });
    if (error?.code === "PGRST202") return { error: "Удаление сохранённых площадок станет доступно после обновления базы." };
    if (error) return { error: unavailable };
    if (data === "published") return { error: "У этой площадки есть опубликованные выпуски в архиве." };
    if (data === "changed") return { error: conflictMessage };
    if (data === "access_denied") return { error: sessionError };
    if (data !== "deleted" && data !== "missing") return { error: unavailable };
    for (const path of ["/", "/studio", `/studio/${itemId}`, "/schedule"]) revalidatePath(path);
    return { error: null };
  } catch {
    return { error: unavailable };
  }
}

export async function saveStudioVariant(userId: string, input: unknown) {
  const parsed = saveVariantSchema.safeParse(input);
  if (!parsed.success) return { error: badInput };
  const supabase = await clientFor(userId);
  if (!supabase) return { error: sessionError };
  const variant = parsed.data;
  try {
    const workspaceId = await findWorkspace(supabase, userId);
    if (!workspaceId) return { error: sessionError };
    const fields = { text_body: variant.text, hashtags: variant.hashtags };
    if (variant.revision === null) {
      const { data, error } = await supabase.from("content_variants").insert({
        workspace_id: workspaceId, item_id: variant.itemId, platform_key: variant.platform, ...fields,
      }).select("created_at").single<{ created_at: string }>();
      if (error?.code === "23505") {
        const existing = await supabase.from("content_variants").select("created_at,revision,text_body,hashtags")
          .eq("workspace_id", workspaceId).eq("item_id", variant.itemId).eq("platform_key", variant.platform)
          .maybeSingle<{ created_at: string; revision: number; text_body: string; hashtags: string }>();
        if (existing.error) return { error: saveFailureMessage(existing.error) };
        const saved = existing.data;
        if (saved?.revision !== 0 || saved.text_body !== variant.text || saved.hashtags !== variant.hashtags) {
          return { error: variantConflict };
        }
        revalidatePath(`/studio/${variant.itemId}`);
        return { error: null, createdAt: saved.created_at };
      }
      if (error) return { error: saveFailureMessage(error) };
      revalidatePath(`/studio/${variant.itemId}`);
      return { error: null, createdAt: data.created_at };
    }
    if (!variant.createdAt) return { error: variantConflict };
    const { data, error } = await supabase.from("content_variants").update({
      ...fields, revision: variant.revision + 1, updated_at: new Date().toISOString(),
    }).eq("workspace_id", workspaceId).eq("item_id", variant.itemId).eq("platform_key", variant.platform)
      .eq("revision", variant.revision).eq("created_at", variant.createdAt).select("revision").maybeSingle();
    if (error) return { error: saveFailureMessage(error) };
    return data ? { error: null } : { error: variantConflict };
  } catch {
    return { error: saveError };
  }
}

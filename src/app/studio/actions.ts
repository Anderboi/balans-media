"use server";

import { revalidatePath } from "next/cache";
import { importArticleDocument, validateArticleDocument } from "@/lib/article-document";
import { folderName } from "@/lib/file-layout";
import { changePackageSchema, createItemSchema, createPackageSchema, documentFromNote, importMaterialSchema, removeMaterialSchema, saveItemSchema, saveVariantSchema, type CarouselSlide } from "@/lib/studio";
import { ensureWorkspace, findWorkspace } from "@/lib/supabase/ideas";
import { clientFor } from "@/lib/supabase/server";
import { readSourceIdea } from "@/lib/supabase/studio";

const sessionError = "Сеанс изменился. Войдите снова.";
const saveError = "Не удалось сохранить изменения. Попробуйте ещё раз.";
const conflict = "Данные изменились в другом окне. Скопируйте свой текст и обновите страницу.";
const badInput = "Проверьте длину и формат полей.";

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
    for (const path of ["/", "/studio", `/studio/${id}`, `/studio/${id}/montage`, "/schedule", "/archive"]) {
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
    return { error: saveError };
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
  if (!parsed.success) return { error: "Проверьте название и HTTPS-ссылку на материал." };
  const supabase = await clientFor(userId);
  if (!supabase) return { error: sessionError };
  const { id, title, format, ideaId, packageId } = parsed.data;
  const sourceUrl = "sourceUrl" in parsed.data ? parsed.data.sourceUrl : null;
  try {
    const workspaceId = await ensureWorkspace(supabase, userId);
    const idea = ideaId ? await readSourceIdea(supabase, workspaceId, ideaId) : null;
    if (ideaId && !idea) return { error: "Исходная идея недоступна." };
    const { error } = await supabase.from("content_items").upsert({
      id, title, format, workspace_id: workspaceId, package_id: packageId, idea_id: ideaId,
      status: sourceUrl ? "ready" : "draft", source_url: sourceUrl,
      document: format === "article" ? documentFromNote(idea?.note ?? "") : null,
      text_body: format === "post" ? (idea?.note ?? "") : "",
    }, { onConflict: "workspace_id,id", ignoreDuplicates: true });
    return { error: error ? saveError : null };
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
    const { error } = material.platforms.length
      ? await supabase.rpc("import_material_into_reserve", { item, platform_keys: material.platforms })
      : await supabase.from("content_items").upsert(item, { onConflict: "workspace_id,id", ignoreDuplicates: true });
    if (!error && material.platforms.length) {
      revalidatePath("/");
      revalidatePath("/schedule");
    }
    return { error: error ? saveError : null };
  } catch {
    return { error: saveError };
  }
}

export async function saveStudioMaterial(userId: string, input: unknown) {
  const parsed = saveItemSchema.safeParse(input);
  if (!parsed.success) return { error: badInput };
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
      title: material.title,
      status: material.status,
      source_url: "sourceUrl" in material ? material.sourceUrl ?? null : null,
      document: material.format === "article" ? material.document
        : material.format === "carousel" && material.slides ? { type: "carousel", slides: material.slides } : null,
      text_body: material.format === "post" ? material.text : "",
      revision: material.revision + 1,
      updated_at: new Date().toISOString(),
    }).eq("workspace_id", workspaceId).eq("id", material.id)
      .eq("format", material.format).eq("revision", material.revision).select("revision").maybeSingle();
    if (error) return { error: saveError };
    return data ? { error: null } : { error: conflict };
  } catch {
    return { error: saveError };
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
      const { error } = await supabase.from("content_variants").insert({
        workspace_id: workspaceId, item_id: variant.itemId, platform_key: variant.platform, ...fields,
      });
      return { error: error?.code === "23505" ? conflict : error ? saveError : null };
    }
    const { data, error } = await supabase.from("content_variants").update({
      ...fields, revision: variant.revision + 1, updated_at: new Date().toISOString(),
    }).eq("workspace_id", workspaceId).eq("item_id", variant.itemId).eq("platform_key", variant.platform)
      .eq("revision", variant.revision).select("revision").maybeSingle();
    if (error) return { error: saveError };
    return data ? { error: null } : { error: conflict };
  } catch {
    return { error: saveError };
  }
}

import type { ZodError } from "zod";
import type { SaveMaterial } from "./studio.ts";

export const conflictMessage = "Карточка устарела: монтаж уже изменился в другой вкладке. Скопируйте введённые значения и обновите страницу.";
export const networkMessage = "Нет связи с сервером. Проверьте подключение и повторите попытку.";
export const permissionMessage = "Недостаточно прав для сохранения. Войдите снова или проверьте доступ к рабочей области.";
export const serverMessage = "Сервер не сохранил изменения. Повторите попытку.";
export const unexpectedMessage = "Не удалось получить ответ сервера. Повторите попытку.";
export const validationMessageDefault = "Проверьте выделенные поля карточки.";

/** Only card fields. The montage, its revision and template settings stay untouched. */
export function materialUpdateFields(material: SaveMaterial) {
  return {
    title: material.title,
    status: material.status,
    source_url: "sourceUrl" in material ? material.sourceUrl ?? null : null,
    document: material.format === "article" ? material.document
      : material.format === "carousel" && material.slides
        ? { type: "carousel" as const, slides: material.slides }
        : null,
    text_body: material.format === "post" ? material.text : "",
  };
}

export function validationErrorMessage(error: ZodError) {
  const issue = error.issues[0];
  const path = issue?.path.join(".") ?? "";
  if (path === "sourceUrl") return "Ссылка должна начинаться с https:// и быть корректным адресом.";
  if (path === "title") return "Название должно быть от 1 до 160 символов.";
  if (path === "status") return "Выберите корректный статус готовности.";
  if (path.startsWith("slides")) return "Проверьте состав и порядок слайдов.";
  return validationMessageDefault;
}

/**
 * Maps Postgres/PostgREST/network errors to user-facing text. Internal codes
 * and server messages never reach the card.
 */
export function saveFailureMessage(error: { code?: string; message?: string } | null | undefined) {
  const code = error?.code ?? "";
  if (code === "23505" || code === "PGRST116") return conflictMessage;
  if (code === "23514") return "Готовый ролик пока нельзя сохранить: сохраните монтаж и повторите попытку. Внешняя ссылка не обязательна.";
  if (code === "42501") return permissionMessage;
  if (["PGRST301", "PGRST302"].includes(code)) return "Сеанс истёк. Войдите снова.";
  if (["PGRST000", "PGRST001", "PGRST002", "PGRST003", "08000", "08001", "08003", "08006"]
    .includes(code) || /fetch failed|network|timeout|ECONN|ETIMEDOUT/i.test(error?.message ?? "")) return networkMessage;
  return serverMessage;
}

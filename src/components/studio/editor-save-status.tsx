import type { EditorSaveStatus } from "@/components/studio/use-editor-autosave";

const labels: Record<EditorSaveStatus, string> = {
  idle: "Все изменения сохранены.",
  saving: "Сохранение…",
  saved: "Все изменения сохранены.",
  local: "Черновик сохранён локально.",
  error: "Не удалось синхронизировать.",
  conflict: "Проект изменён в другой вкладке. Черновик сохранён локально.",
};

export function EditorSaveStatus({ status, message }: { status: EditorSaveStatus; message?: string }) {
  return <div className={status === "error" || status === "conflict" ? "save-status save-status-error" : "save-status"}
    role="status" aria-live="polite">
    <span>{labels[status]}</span>
    {(status === "error" || status === "conflict") && message && <small>{message}</small>}
  </div>;
}

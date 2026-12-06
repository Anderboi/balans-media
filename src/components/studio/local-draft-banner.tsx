import { Button } from "@/components/ui/button";

const format = new Intl.DateTimeFormat("ru-RU", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export function LocalDraftBanner({ savedAt, draftRevision, serverRevision, busy, onRestore, onDiscard }: {
  savedAt: number; draftRevision: number; serverRevision: number; busy?: boolean;
  onRestore: () => void; onDiscard: () => void;
}) {
  const conflict = draftRevision !== serverRevision;
  return <div className={conflict ? "local-draft local-draft-conflict" : "local-draft"} role="status">
    <p>
      Найден локальный черновик от {format.format(new Date(savedAt))}. Версия черновика r{draftRevision}, серверная r{serverRevision}.
      {conflict ? " Версии различаются: выберите, что восстановить. Серверная версия автоматически не перезаписывается." : " Черновик содержит несохранённые изменения."}
    </p>
    <div className="studio-actions">
      <Button disabled={busy} onClick={onRestore}>Восстановить черновик</Button>
      <Button variant="ghost" disabled={busy} onClick={onDiscard}>Оставить серверную</Button>
    </div>
  </div>;
}

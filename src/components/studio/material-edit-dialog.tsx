import { useState, type FormEvent } from "react";
import { editLibraryItem } from "@/app/studio/library-edit-actions";
import { SchedulePlanningDialog } from "@/components/schedule/schedule-planning-dialog";
import { Button } from "@/components/ui/button";
import type { StudioItemSummary } from "@/lib/studio";

export function MaterialEditDialog({ kind, item, userId, packageNames, onClose, onSaved }: {
  kind: "rename" | "package";
  item: StudioItemSummary;
  userId: string;
  packageNames: Map<string, string>;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const rename = kind === "rename";
  const initial = rename ? item.title : item.package_id ?? "";
  const [value, setValue] = useState(initial);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (pending || value.trim() === initial || (rename && !value.trim())) return;
    setError("");
    setPending(true);
    try {
      const result = await editLibraryItem(userId, {
        kind, id: item.id, revision: item.revision,
        ...(rename ? { title: value } : { packageId: value || null, previousPackageId: item.package_id }),
      });
      if (result.error) setError(result.error);
      else onSaved(rename ? "Новое название — «" + value.trim() + "»." : "Пакет материала изменён.");
    } catch {
      setError("Не удалось сохранить изменения. Повторите попытку.");
    } finally {
      setPending(false);
    }
  }

  return <SchedulePlanningDialog id="materials-edit" title={rename ? "Переименовать материал" : "Изменить пакет"}
    description={item.title} busy={pending} onClose={onClose}>
    <form className="idea-form" onSubmit={submit}>
      <label htmlFor="materials-value">{rename ? "Название" : "Контент-пакет"}</label>
      {rename ? <input id="materials-value" required maxLength={160} value={value} disabled={pending}
        onChange={e => setValue(e.target.value)} /> : <>
        <select id="materials-value" value={value} disabled={pending} onChange={e => setValue(e.target.value)}>
          <option value="">Самостоятельный материал</option>
          {Array.from(packageNames, ([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select>
        <p className="muted mt-2">Существующие файлы останутся в своих папках.</p>
      </>}
      {error && <p role="alert" className="form-error">{error}</p>}
      <div className="form-actions">
        <Button variant="ghost" disabled={pending} onClick={onClose}>Отмена</Button>
        <Button type="submit" busy={pending} disabled={initial === value.trim() || (rename && !value.trim())}>Сохранить</Button>
      </div>
    </form>
  </SchedulePlanningDialog>;
}

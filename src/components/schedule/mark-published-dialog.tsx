"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { X } from "lucide-react";
import { markScheduledPublished } from "@/app/studio/publication-actions";
import { Button } from "@/components/ui/button";
import { publicationLabel } from "@/lib/publication-methods";
import type { Publication, PublicationEntry } from "@/lib/publications";

const control = "min-h-11 min-w-0 w-full rounded-control border border-input bg-card px-3 py-2 text-base";

export function MarkPublishedDialog({ userId, entries, today, onClose, onSaved }: {
  userId: string;
  entries: PublicationEntry[];
  today: string;
  onClose: () => void;
  onSaved: (saved: Publication[]) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const pending = useRef(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState(() => entries.map(({ id }) => id));
  const first = entries[0];
  const planned = first.scheduled_on;
  const chosen = entries.filter(({ id }) => selected.includes(id));
  const label = (entry: PublicationEntry) => publicationLabel(entry.platform_key, entry.publication_method, entry.platform.label);

  useEffect(() => { dialog.current?.showModal(); }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current || !chosen.length) return;
    const fields = new FormData(event.currentTarget);
    pending.current = true;
    setSaving(true);
    setError("");
    try {
      const result = await markScheduledPublished(userId, {
        itemId: first.item_id, planned, slot: first.schedule_slot ?? null, date: fields.get("date"),
        releases: chosen.map(({ id, revision }) => ({ id, revision, url: fields.get(id) })),
      });
      if ("error" in result) {
        setError(result.error);
        return;
      }
      dialog.current?.close();
      onSaved(result.data);
    } catch {
      setError("Проверьте соединение и обновите график, чтобы уточнить статус.");
    } finally {
      pending.current = false;
      setSaving(false);
    }
  }

  return <dialog ref={dialog} className="idea-dialog" aria-labelledby="publish-heading"
    onCancel={(event) => { if (pending.current) event.preventDefault(); }} onClose={onClose}>
    <div className="dialog-heading">
      <h2 id="publish-heading">Отметить публикацию</h2>
      <Button variant="ghost" aria-label="Закрыть" disabled={saving} onClick={() => dialog.current?.close()}>
        <X size={20} strokeWidth={1.75} aria-hidden="true" />
      </Button>
    </div>
    <p className="mt-2 break-words font-medium">{first.material.title}</p>
    <form className="mt-4" onSubmit={submit} onChange={() => setError("")}>
      <fieldset disabled={saving} className="grid min-w-0 gap-4">
        <label className="grid min-w-0 gap-1 text-sm font-medium">Дата публикации
          <input type="date" name="date" className={control + " max-w-60"} required max={today}
            defaultValue={planned && planned < today ? planned : today} />
        </label>
        <fieldset className="min-w-0 divide-y divide-border">
          <legend className="mb-1 text-sm font-medium">Где уже вышел материал</legend>
          {entries.map((entry) => <label key={entry.id} className="flex min-h-11 cursor-pointer items-center gap-2 text-sm">
            <input type="checkbox" className="size-4 shrink-0 accent-foreground" checked={selected.includes(entry.id)}
              onChange={(event) => setSelected(event.target.checked
                ? [...selected, entry.id] : selected.filter((id) => id !== entry.id))} />
            {label(entry)}
          </label>)}
        </fieldset>
        {chosen.length > 0 && <details className="min-w-0">
          <summary className="cursor-pointer py-2 text-sm">Ссылки на публикации · необязательно</summary>
          {entries.map((entry) => <label key={entry.id} className={selected.includes(entry.id) ? "mt-2 grid min-w-0 gap-1 text-sm" : "hidden"}>
            {label(entry)}
            <input name={entry.id} type="url" placeholder="https://…" maxLength={2048}
              disabled={!selected.includes(entry.id)} className={control}
              onInvalid={(event) => { event.currentTarget.closest("details")!.open = true; }} />
          </label>)}
        </details>}
      </fieldset>
      {error && <p role="alert" className="form-error">{error}</p>}
      <div className="form-actions flex-wrap">
        <Button variant="ghost" disabled={saving} onClick={() => dialog.current?.close()}>Отмена</Button>
        <Button type="submit" disabled={saving || !chosen.length}>
          {saving ? "Сохраняем…" : `Отметить · ${chosen.length} из ${entries.length}`}
        </Button>
      </div>
    </form>
  </dialog>;
}

"use client";

import { X } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { createScheduledMaterial } from "@/app/studio/schedule-actions";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { displayDate } from "@/lib/publications";
import type { ScheduleTarget } from "@/lib/schedule-completion";
import { formats } from "@/lib/studio";
import { Zone } from "./zone";

const fieldClass = "min-h-11 w-full min-w-0 rounded-control border border-input bg-card px-3 py-2 text-base";

export type QuickMaterialSlot = ScheduleTarget & {
  revision: number;
  platforms: { key: string; label: string }[];
};

export function ScheduleQuickMaterialDialog({ userId, target, onClose, onSaved }: {
  userId: string;
  target: QuickMaterialSlot;
  onClose: () => void;
  onSaved: (title: string, platformKeys: string[]) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleInput = useRef<HTMLInputElement>(null);
  const pending = useRef(false);
  const attempt = useRef<{ signature: string; id: string }>(null);
  const [title, setTitle] = useState("");
  const [platforms, setPlatforms] = useState(() => target.platforms.map(({ key }) => key));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    dialog.current?.showModal();
    titleInput.current?.focus();
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current || !title.trim() || !platforms.length) return;
    const form = new FormData(event.currentTarget);
    const input = {
      title: title.trim(), description: String(form.get("description") ?? "").trim(),
      date: target.date, slot: target.slot.id, templateRevision: target.revision, platforms: [...platforms].sort(),
    };
    const signature = JSON.stringify(input);
    const id = attempt.current?.signature === signature ? attempt.current.id : crypto.randomUUID();
    attempt.current = { signature, id };
    pending.current = true;
    setSaving(true);
    setError("");
    try {
      const result = await createScheduledMaterial(userId, { ...input, id });
      if ("error" in result) { setError(result.error); return; }
      dialog.current?.close();
      onSaved(input.title, input.platforms);
    } catch {
      setError("Не удалось подтвердить назначение. Повторите отправку с теми же данными.");
    } finally {
      pending.current = false;
      setSaving(false);
    }
  }

  return <dialog ref={dialog} className="idea-dialog" aria-labelledby="quick-material-heading"
    aria-describedby="quick-material-slot" onClose={onClose}
    onCancel={(event) => { if (pending.current) event.preventDefault(); }}>
    <div className="dialog-heading">
      <h2 id="quick-material-heading">Добавить в график</h2>
      <IconButton icon={X} label="Закрыть" variant="ghost" disabled={saving} onClick={() => dialog.current?.close()} />
    </div>
    <p id="quick-material-slot" className="mt-2 break-words text-sm text-muted-foreground">
      {target.slot.title} · {formats[target.slot.format]} · {displayDate(target.date, { day: "numeric", month: "long" })}, {target.slot.time} <Zone />
    </p>
    <form className="mt-4" onSubmit={submit}>
      <fieldset disabled={saving} className="grid min-w-0 gap-3">
        <label className="grid gap-1 text-sm font-medium">
          Название
          <input ref={titleInput} required maxLength={160} value={title} onChange={(event) => setTitle(event.target.value)}
            className={fieldClass} />
        </label>
        <label className="grid gap-1 text-sm font-medium">
          <span>Описание <span className="font-normal text-muted-foreground">по желанию</span></span>
          <textarea name="description" rows={2} maxLength={2000} className={fieldClass} />
        </label>
        <fieldset className="grid min-w-0 gap-1">
          <legend className="mb-1 text-sm font-medium">Площадки</legend>
          {target.platforms.map(({ key, label }) => <label key={key} className="schedule-picker-platform min-h-11 w-full">
            <input type="checkbox" checked={platforms.includes(key)} onChange={(event) => {
              const checked = event.target.checked;
              setPlatforms((current) => checked ? [...current, key] : current.filter((platform) => platform !== key));
            }} />
            {label}
          </label>)}
        </fieldset>
      </fieldset>
      {error && <p role="alert" className="form-error">{error}</p>}
      <div className="form-actions flex-wrap">
        <Button variant="ghost" disabled={saving} onClick={() => dialog.current?.close()}>Отмена</Button>
        <Button type="submit" busy={saving} disabled={!title.trim() || !platforms.length}>
          {saving ? "Назначаем…" : "Добавить и назначить"}
        </Button>
      </div>
    </form>
  </dialog>;
}

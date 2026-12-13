"use client";

import { Zone } from "./zone";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { scheduleReadyVideo } from "@/app/studio/schedule-actions";
import { Button } from "@/components/ui/button";
import { displayDate } from "@/lib/publications";
import type { ScheduleTarget } from "@/lib/schedule-completion";

export type ReadyVideoSlot = ScheduleTarget & {
  revision: number;
  platforms: { key: string; label: string }[];
};

export function ScheduleReadyVideoDialog({ userId, target, onClose, onSaved }: {
  userId: string;
  target: ReadyVideoSlot;
  onClose: () => void;
  onSaved: (platformKeys: string[]) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleInput = useRef<HTMLInputElement>(null);
  const pending = useRef(false);
  const attempt = useRef<{ signature: string; id: string }>(null);
  const [title, setTitle] = useState("");
  const [platforms, setPlatforms] = useState(() =>
    target.platforms.length === 1 ? [target.platforms[0].key] : []);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    dialog.current?.showModal();
    titleInput.current?.focus();
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current || !title.trim() || !platforms.length) return;
    const input = {
      title: title.trim(), date: target.date, slot: target.slot.id,
      templateRevision: target.revision, platforms: [...platforms].sort(),
    };
    const signature = JSON.stringify(input);
    const id = attempt.current?.signature === signature ? attempt.current.id : crypto.randomUUID();
    attempt.current = { signature, id };
    pending.current = true;
    setSaving(true);
    setError("");
    try {
      const result = await scheduleReadyVideo(userId, { ...input, id });
      if ("error" in result) {
        setError(result.error);
        return;
      }
      dialog.current?.close();
      onSaved(input.platforms);
    } catch {
      setError("Не удалось подтвердить сохранение. Повторите отправку с теми же данными.");
    } finally {
      pending.current = false;
      setSaving(false);
    }
  }

  return <dialog ref={dialog} className="idea-dialog" aria-labelledby="ready-video-heading"
    onCancel={(event) => { if (pending.current) event.preventDefault(); }} onClose={onClose}>
    <div className="dialog-heading"><h2 id="ready-video-heading">Добавить готовый ролик</h2></div>
    <p className="mt-2 text-sm text-muted-foreground">
      {target.slot.title} · {displayDate(target.date, { day: "numeric", month: "long" })}, {target.slot.time} <Zone />
    </p>
    <form className="mt-4" onSubmit={(event) => void submit(event)}>
      <fieldset disabled={saving} className="grid gap-4">
        <label className="grid gap-1 text-sm font-medium">
          Название ролика
          <input ref={titleInput} required maxLength={160} value={title} onChange={(event) => setTitle(event.target.value)}
            className="min-h-11 w-full rounded-control border border-input bg-card px-3 py-2" />
        </label>
        <fieldset className="grid gap-1">
          <legend className="mb-1 text-sm font-medium">Площадки</legend>
          {target.platforms.map(({ key, label }) => <label key={key}
            className="flex min-h-11 items-center gap-2 rounded-control border border-border px-3 text-sm">
            <input type="checkbox" checked={platforms.includes(key)} className="size-4 shrink-0 accent-[var(--terra)]"
              onChange={(event) => {
                const checked = event.target.checked;
                setPlatforms((current) => checked ? [...current, key] : current.filter((platform) => platform !== key));
              }} />
            {label}
          </label>)}
        </fieldset>
      </fieldset>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="form-actions flex-wrap">
        <Button variant="ghost" disabled={saving} onClick={() => dialog.current?.close()}>Отмена</Button>
        <Button type="submit" disabled={saving || !title.trim() || !platforms.length}>
          {saving ? "Назначаем…" : "Сохранить и назначить"}
        </Button>
      </div>
    </form>
  </dialog>;
}

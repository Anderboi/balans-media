"use client";

import { CalendarDays, GripVertical, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { applyScheduleAutofill, previewScheduleAutofill } from "@/app/studio/schedule-actions";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { displayDate, shiftDate, type Publication } from "@/lib/publications";
import {
  autofillAssignments, editAutofillSelection, initialAutofillSelection,
  type AutofillPosition, type AutofillPreview, type AutofillSelection,
} from "@/lib/schedule-autofill";
import { releaseCountLabel } from "@/lib/schedule-grouping";
import { ScheduleAutofillBoard } from "./schedule-autofill-board";

export function ScheduleAutofillDialog({ userId, week, onClose, onApplied }: {
  userId: string;
  week: string;
  onClose: () => void;
  onApplied: (entries: Publication[]) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const pending = useRef(false);
  const dragActive = useRef(false);
  const [preview, setPreview] = useState<AutofillPreview>();
  const [selection, setSelection] = useState<AutofillSelection>({});
  const [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(true);
  const [applying, setApplying] = useState(false);
  const [error, setError] = useState("");
  const [stale, setStale] = useState(false);
  const positions = preview?.positions ?? [];
  const count = positions.filter(({ id }) => selection[id]).length;
  const remainingReady = (preview?.readyCount ?? 0) - count;
  const locked = applying || stale;

  function edit(position: AutofillPosition, id: string) {
    setError("");
    setSelection((current) => editAutofillSelection(positions, current, position, id));
  }

  useEffect(() => { dialog.current?.showModal(); }, []);

  useEffect(() => {
    let active = true;
    void previewScheduleAutofill(userId, week).then((result) => {
      if (!active) return;
      if ("error" in result) setError(result.error);
      else {
        setPreview(result.data);
        setSelection(initialAutofillSelection(result.data.positions));
      }
    }).catch(() => {
      if (active) setError("Не удалось подготовить предложения. Повторите попытку.");
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [userId, week, refresh]);

  function refreshPreview() {
    setPreview(undefined);
    setSelection({});
    setLoading(true);
    setError("");
    setStale(false);
    setRefresh((value) => value + 1);
  }

  async function apply() {
    if (pending.current || stale || !preview || !count) return;
    pending.current = true;
    setApplying(true);
    setError("");
    try {
      const result = await applyScheduleAutofill(userId, {
        week: preview.week, templateRevision: preview.templateRevision,
        assignments: autofillAssignments(preview, selection),
      });
      if ("error" in result) {
        setError(result.error.message);
        setStale(["position_occupied", "slot_incompatible", "release_changed", "template_changed", "past_date"]
          .includes(result.error.code));
        return;
      }
      dialog.current?.close();
      onApplied(result.data);
    } catch {
      setError("Не удалось подтвердить применение пересчёта. Повторите попытку.");
    } finally {
      pending.current = false;
      setApplying(false);
    }
  }

  const dateLabel = (day: string) => displayDate(day, { day: "numeric", month: "long" });
  return <dialog ref={dialog} className="idea-dialog schedule-autofill-dialog" aria-labelledby="autofill-heading"
    onCancel={(event) => { if (pending.current || dragActive.current) event.preventDefault(); }} onClose={onClose}>
    <header className="autofill-header">
      <span className="autofill-calendar-icon"><CalendarDays size={22} aria-hidden="true" /></span>
      <div className="min-w-0">
        <h2 id="autofill-heading">Предложения для графика</h2>
        <p>{dateLabel(week)} — {dateLabel(shiftDate(week, 6))} · МСК</p>
      </div>
      <IconButton label="Закрыть" icon={X} variant="ghost" className="autofill-close" disabled={applying}
        onClick={() => dialog.current?.close()} />
    </header>
    {loading && <p className="autofill-empty" role="status">Ищем свободные места для готовых выпусков…</p>}
    {preview && positions.length > 0 && <>
      <p className="autofill-hint"><GripVertical size={17} aria-hidden="true" />
        Перетащите за ручку или нажмите на карточку, чтобы изменить выпуск.
      </p>
      <ScheduleAutofillBoard positions={positions} releases={preview.releases} selection={selection}
        locked={locked} onDragStateChange={(active) => { dragActive.current = active; }} onEdit={edit} />
    </>}
    {preview && !positions.length && <p className="autofill-empty">На этой неделе пока нет подходящих назначений.</p>}
    {error && <p className="form-error autofill-error" role="alert">{error}</p>}
    <footer className="autofill-footer">
      {preview && <div className="min-w-0">
        {positions.length > 0 && <p className="autofill-count" role="status">
          {count ? `К назначению · ${releaseCountLabel(count)}` : "Нет выпусков к назначению"}
        </p>}
        {preview.pinnedCount > 0 && <p>Закреплено · {releaseCountLabel(preview.pinnedCount)}</p>}
        {remainingReady > 0 && <p>Готовых выпусков в резерве после применения · {remainingReady}</p>}
        {preview.drafts > 0 && <p>Выпусков из черновиков · {preview.drafts}</p>}
      </div>}
      <div className="autofill-footer-actions">
        <Button variant="ghost" disabled={applying} onClick={() => dialog.current?.close()}>Отмена</Button>
        {stale || (error && !preview) ? <Button onClick={refreshPreview}>Пересчитать заново</Button>
          : positions.length > 0 && <Button disabled={applying || !count} onClick={() => void apply()}>
            {applying ? "Назначаем…" : "Применить предложения"}
          </Button>}
      </div>
    </footer>
  </dialog>;
}

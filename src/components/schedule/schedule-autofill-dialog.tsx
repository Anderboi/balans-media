"use client";

import { Zone } from "./zone";
import { CalendarDays, GripVertical, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { applyScheduleAutofill, previewScheduleAutofill } from "@/app/studio/schedule-actions";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { displayDate, shiftDate, type Publication } from "@/lib/publications";
import {
  autofillAssignments, exceedsDailyLimit, editAutofillSelection, initialAutofillSelection,
  type AutofillPosition, type AutofillPreview, type AutofillSelection,
} from "@/lib/schedule-autofill";
import { releaseCountLabel } from "@/lib/schedule-grouping";
import { ScheduleAutofillBoard } from "./schedule-autofill-board";

export function ScheduleAutofillDialog({ userId, week, missed = false, onClose, onApplied }: {
  userId: string;
  week: string;
  missed?: boolean;
  onClose: () => void;
  onApplied: (entries: Publication[], moved: number) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const pending = useRef(false);
  const dragActive = useRef(false);
  const [preview, setPreview] = useState<AutofillPreview>();
  const [selection, setSelection] = useState<AutofillSelection>({});
  const [dailyLimit, setDailyLimit] = useState(0);
  const [weeks, setWeeks] = useState(1);
  const [redistribute, setRedistribute] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(true);
  const [applying, setApplying] = useState(false);
  const [error, setError] = useState("");
  const [stale, setStale] = useState(false);
  const positions = preview?.positions ?? [];
  const assignments = preview ? autofillAssignments(preview, selection) : [];
  const count = assignments.length;
  const overLimit = exceedsDailyLimit(positions, selection);
  const moved = assignments.filter(({ from_date }) => from_date).length;
  const remainingReady = (preview?.readyCount ?? 0) - (count - moved);
  const locked = applying || stale;

  function edit(position: AutofillPosition, id: string) {
    setError("");
    setSelection((current) => editAutofillSelection(positions, current, position, id));
  }

  useEffect(() => { dialog.current?.showModal(); }, []);

  useEffect(() => {
    let active = true;
    void previewScheduleAutofill(userId, week, redistribute, weeks, missed, dailyLimit).then((result) => {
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
  }, [userId, week, refresh, redistribute, weeks, missed, dailyLimit]);

  function refreshPreview() {
    setPreview(undefined);
    setSelection({});
    setLoading(true);
    setError("");
    setStale(false);
    setRefresh((value) => value + 1);
  }

  async function apply() {
    if (pending.current || stale || !preview || !count || count > 800 || overLimit) return;
    pending.current = true;
    setApplying(true);
    setError("");
    try {
      const result = await applyScheduleAutofill(userId, {
        week: preview.week, templateRevision: preview.templateRevision,
        assignments, revisions: preview.revisions, missed, dailyLimit,
      });
      if ("error" in result) {
        setError(result.error.message);
        setStale(["position_occupied", "slot_incompatible", "release_changed", "template_changed", "past_date"]
          .includes(result.error.code));
        return;
      }
      dialog.current?.close();
      onApplied(result.data, moved);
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
        <h2 id="autofill-heading">{missed ? "Перенос пропущенных" : "Предложения для графика"}</h2>
        <p>{dateLabel(week)} — {dateLabel(shiftDate(week, weeks * 7 - 1))} · <Zone /></p>
      </div>
      <select className="ml-auto min-h-10 shrink-0 rounded-lg border bg-card px-2 text-sm" aria-label="Период пересчёта"
        value={weeks} disabled={applying} onChange={(event) => { setWeeks(Number(event.target.value)); refreshPreview(); }}>
        <option value={1}>1 неделя</option><option value={2}>2 недели</option><option value={4}>4 недели</option>
      </select>
      <IconButton label="Закрыть" icon={X} variant="ghost" className="autofill-close" disabled={applying}
        onClick={() => dialog.current?.close()} />
    </header>
    {!missed && <div className="mx-3 mb-2 flex rounded-xl bg-muted p-1 sm:mx-6" role="group" aria-label="Режим пересчёта">
      {["Из резерва", "Перераспределить"].map((label, index) => <button key={label} type="button"
        className="min-h-10 flex-1 rounded-lg px-1 text-sm font-medium aria-pressed:bg-card aria-pressed:shadow-sm"
        aria-pressed={redistribute === Boolean(index)} disabled={applying}
        onClick={() => {
          if (redistribute === Boolean(index)) return;
          setRedistribute(Boolean(index));
          refreshPreview();
        }}>{label}</button>)}
    </div>}
    <label className="mx-3 mb-2 flex items-center justify-between gap-2 text-sm sm:mx-6">
      Выпусков в день на площадку
      <select className="min-h-9 rounded-lg border bg-card px-2" value={dailyLimit} disabled={applying}
        onChange={(event) => { setDailyLimit(Number(event.target.value)); refreshPreview(); }}>
        <option value={0}>Без лимита</option>
        {Array.from({ length: 10 }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}
      </select>
    </label>
    {loading && <p className="autofill-empty" role="status">Ищем свободные места для готовых выпусков…</p>}
    {preview && positions.length > 0 && <>
      <p className="autofill-hint"><GripVertical size={17} aria-hidden="true" />
        {missed ? "Перенесём только выбранные выпуски. Остальные останутся на прежних датах." : redistribute ? "Закрываем ранние окна и добавляем выпуски из резерва. Закреплённые остаются на месте."
          : "Перетащите за ручку или нажмите на карточку, чтобы изменить выпуск."}
      </p>
      <ScheduleAutofillBoard positions={positions} releases={preview.releases} selection={selection}
        locked={locked} onDragStateChange={(active) => { dragActive.current = active; }} onEdit={edit} />
    </>}
    {preview && !positions.length && <p className="autofill-empty">В выбранном периоде нет подходящих назначений.</p>}
    {overLimit && <p className="form-error autofill-error" role="alert">Превышен дневной лимит. Перенесите выпуск на другой день или уберите его из предложений.</p>}
    {count > 800 && <p className="form-error autofill-error" role="alert">За раз можно изменить до 800 выпусков. Сократите период.</p>}
    {error && <p className="form-error autofill-error" role="alert">{error}</p>}
    <footer className="autofill-footer">
      {preview && <div className="min-w-0">
        {positions.length > 0 && <p className="autofill-count" role="status">
          {missed ? `К переносу · ${count} из ${preview.missedCount}` : redistribute ? (count ? `Переносов · ${moved} · Из резерва · ${count - moved}` : "Нет изменений") : count ? `К назначению · ${releaseCountLabel(count)}` : "Нет выпусков к назначению"}
        </p>}
        {missed && (preview.missedCount ?? 0) > count && <p>Останутся без переноса · {(preview.missedCount ?? 0) - count}</p>}
        {weeks > 1 && <p>История и отмена доступны в первой неделе периода.</p>}
        {preview.pinnedCount > 0 && <p>Закреплено · {releaseCountLabel(preview.pinnedCount)}</p>}
        {remainingReady > 0 && <p>Готовых выпусков в резерве после применения · {remainingReady}</p>}
        {preview.drafts > 0 && <p>Выпусков из черновиков · {preview.drafts}</p>}
      </div>}
      <div className="autofill-footer-actions">
        <Button variant="ghost" disabled={applying} onClick={() => dialog.current?.close()}>Отмена</Button>
        {stale || (error && !preview) ? <Button onClick={refreshPreview}>Пересчитать заново</Button>
          : positions.length > 0 && <Button disabled={applying || !count || count > 800 || overLimit} onClick={() => void apply()}>
            {applying ? "Назначаем…" : "Применить предложения"}
          </Button>}
      </div>
    </footer>
  </dialog>;
}

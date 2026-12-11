"use client";

import { useEffect, useRef, useState } from "react";
import { applyScheduleAutofill, previewScheduleAutofill } from "@/app/studio/schedule-actions";
import { Button } from "@/components/ui/button";
import { displayDate, shiftDate, type Publication } from "@/lib/publications";
import {
  assignedAutofillPositions, autofillAssignments, autofillChoices, editAutofillSelection, initialAutofillSelection,
  type AutofillPosition, type AutofillPreview, type AutofillSelection,
} from "@/lib/schedule-autofill";
import { releaseCountLabel } from "@/lib/schedule-grouping";

export function ScheduleAutofillDialog({ userId, week, onClose, onApplied }: {
  userId: string;
  week: string;
  onClose: () => void;
  onApplied: (entries: Publication[]) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const pending = useRef(false);
  const [preview, setPreview] = useState<AutofillPreview>();
  const [selection, setSelection] = useState<AutofillSelection>({});
  const [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(true);
  const [applying, setApplying] = useState(false);
  const [error, setError] = useState("");
  const [stale, setStale] = useState(false);
  const positions = preview?.positions ?? [];
  const releases = new Map(preview?.releases.map((release) => [release.id, release]));
  const assigned = assignedAutofillPositions(positions, selection);
  const groups = new Map<string, AutofillPosition[]>();
  const count = assigned.size;
  const remainingReady = (preview?.readyCount ?? 0) - count;

  for (const position of positions) {
    const group = groups.get(position.slot) ?? [];
    group.push(position);
    groups.set(position.slot, group);
  }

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
    onCancel={(event) => { if (pending.current) event.preventDefault(); }} onClose={onClose}>
    <div className="dialog-heading"><h2 id="autofill-heading">Предложения для графика</h2></div>
    <p className="mt-2 text-sm text-muted-foreground">{dateLabel(week)} — {dateLabel(shiftDate(week, 6))}</p>
    {loading && <p className="mt-3 text-sm" role="status">Ищем свободные места для готовых выпусков…</p>}
    {positions.length > 0 && <>
      <p className="mt-3 text-sm text-muted-foreground">
        Выберите другой материал в списке или нажмите «Убрать». Совместимые выпуски можно поменять местами.
      </p>
      <p className="mt-3 text-sm font-medium" role="status">
        {count ? `К назначению · ${releaseCountLabel(count)}` : "Нет выпусков к назначению."}
      </p>
      <ul aria-label="Предлагаемые назначения" tabIndex={0} className="mt-2 max-h-[48vh] space-y-2 overflow-y-auto">
        {[...groups.entries()].map(([key, rows]) => {
          const first = rows[0];
          return <li key={key} className="rounded-control border border-border p-3">
            <p className="text-xs text-muted-foreground">{dateLabel(first.date)} · {first.time} МСК</p>
            <h3 className="mt-1 break-words text-sm font-medium">{first.slotTitle}</h3>
            {rows.map((position) => {
              const value = selection[position.id] ?? "";
              const label = `${position.label} · ${position.slotTitle} · ${dateLabel(position.date)}, ${position.time}`;
              const selectId = `autofill-${position.id}`;
              return <div key={position.id} className="mt-2">
                <label htmlFor={selectId} className="block text-xs text-muted-foreground">{position.label}</label>
                <div className="mt-1 flex items-center gap-2">
                  <select id={selectId} aria-label={label} value={value} disabled={applying || stale}
                    onChange={(event) => edit(position, event.target.value)}
                    className="min-h-11 min-w-0 flex-1 rounded-control border border-input bg-card px-3 py-2 text-sm">
                    <option value="">Оставить свободным</option>
                    {autofillChoices(position, selection, assigned).map(({ id, source }) => {
                      const release = releases.get(id);
                      if (!release) return null;
                      const method = release.label !== position.label ? ` · ${release.label}` : "";
                      const action = source
                        ? ` — ${value ? "обмен" : "перенос"} с ${dateLabel(source.date)}, ${source.time} · ${source.slotTitle}` : "";
                      return <option key={id} value={id}>{release.title}{method}{action}</option>;
                    })}
                  </select>
                  {value && <Button variant="ghost" aria-label={`Убрать · ${label}`} disabled={applying || stale}
                    onClick={() => {
                      document.getElementById(selectId)?.focus();
                      edit(position, "");
                    }}>Убрать</Button>}
                </div>
              </div>;
            })}
          </li>;
        })}
      </ul>
    </>}
    {preview && !positions.length && <p className="mt-3 text-sm">На этой неделе пока нет подходящих назначений.</p>}
    {preview && (remainingReady > 0 || preview.drafts > 0) && <p className="mt-3 text-xs text-muted-foreground">
      {remainingReady > 0 && `Готовых выпусков останется в резерве · ${remainingReady}. `}
      {preview.drafts > 0 && `Выпусков со статусом материала «Черновик» · ${preview.drafts}.`}
    </p>}
    {error && <p className="form-error" role="alert">{error}</p>}
    <div className="form-actions flex-wrap">
      <Button variant="ghost" disabled={applying} onClick={() => dialog.current?.close()}>Закрыть</Button>
      {stale || (error && !preview) ? <Button onClick={refreshPreview}>Пересчитать заново</Button>
        : positions.length > 0 && <Button disabled={applying || !count} onClick={() => void apply()}>
          {applying ? "Назначаем…" : "Применить предложения"}
        </Button>}
    </div>
  </dialog>;
}

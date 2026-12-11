"use client";

import { useEffect, useRef, useState } from "react";
import { applyScheduleAutofill, previewScheduleAutofill } from "@/app/studio/schedule-actions";
import { Button } from "@/components/ui/button";
import { displayDate, shiftDate, type Publication } from "@/lib/publications";
import type { AutofillAssignment, AutofillPreview } from "@/lib/schedule-autofill";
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
  const [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(true);
  const [applying, setApplying] = useState(false);
  const [error, setError] = useState("");
  const [stale, setStale] = useState(false);
  const groups = new Map<string, AutofillAssignment[]>();

  for (const assignment of preview?.assignments ?? []) {
    const key = `${assignment.date}:${assignment.slot}:${assignment.itemId}`;
    const group = groups.get(key) ?? [];
    group.push(assignment);
    groups.set(key, group);
  }

  useEffect(() => { dialog.current?.showModal(); }, []);

  useEffect(() => {
    let active = true;
    void previewScheduleAutofill(userId, week).then((result) => {
      if (!active) return;
      if ("error" in result) setError(result.error);
      else setPreview(result.data);
    }).catch(() => {
      if (active) setError("Не удалось подготовить предложения. Повторите попытку.");
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [userId, week, refresh]);

  function refreshPreview() {
    setPreview(undefined);
    setLoading(true);
    setError("");
    setStale(false);
    setRefresh((value) => value + 1);
  }

  async function apply() {
    if (pending.current || stale || !preview?.assignments.length) return;
    pending.current = true;
    setApplying(true);
    setError("");
    try {
      const result = await applyScheduleAutofill(userId, {
        week: preview.week, templateRevision: preview.templateRevision,
        assignments: preview.assignments.map(({ id, revision, date, slot }) => ({ id, revision, date, slot })),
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
  return <dialog ref={dialog} className="idea-dialog" aria-labelledby="autofill-heading"
    onCancel={(event) => { if (pending.current) event.preventDefault(); }} onClose={onClose}>
    <div className="dialog-heading"><h2 id="autofill-heading">Предложения для графика</h2></div>
    <p className="mt-2 text-sm text-muted-foreground">{dateLabel(week)} — {dateLabel(shiftDate(week, 6))}</p>
    {loading && <p className="mt-3 text-sm" role="status">Ищем свободные места для готовых выпусков…</p>}
    {!!preview?.assignments.length && <>
      <p className="mt-3 text-sm font-medium">К назначению · {releaseCountLabel(preview.assignments.length)}</p>
      <ul aria-label="Предлагаемые назначения" tabIndex={0} className="mt-2 max-h-[48vh] space-y-2 overflow-y-auto">
        {[...groups.entries()].map(([key, rows]) => {
          const first = rows[0];
          return <li key={key} className="rounded-control border border-border p-3">
            <p className="text-xs text-muted-foreground">{dateLabel(first.date)} · {first.time} МСК · {first.slotTitle}</p>
            <p className="mt-1 break-words text-sm font-medium">{first.title}</p>
            <p className="mt-0.5 text-xs text-muted-foreground">{rows.map(({ platform }) => platform).join(", ")}</p>
          </li>;
        })}
      </ul>
    </>}
    {preview && !preview.assignments.length && <p className="mt-3 text-sm">На этой неделе пока нет подходящих назначений.</p>}
    {preview && (preview.remainingReady > 0 || preview.drafts > 0) && <p className="mt-3 text-xs text-muted-foreground">
      {preview.remainingReady > 0 && `Готовых выпусков, для которых не нашлось места · ${preview.remainingReady}. `}
      {preview.drafts > 0 && `Выпусков со статусом материала «Черновик» · ${preview.drafts}.`}
    </p>}
    {error && <p className="form-error" role="alert">{error}</p>}
    <div className="form-actions flex-wrap">
      <Button variant="ghost" disabled={applying} onClick={() => dialog.current?.close()}>Закрыть</Button>
      {stale || (error && !preview) ? <Button onClick={refreshPreview}>Пересчитать заново</Button>
        : !!preview?.assignments.length && <Button disabled={applying} onClick={() => void apply()}>
          {applying ? "Назначаем…" : "Применить предложения"}
        </Button>}
    </div>
  </dialog>;
}

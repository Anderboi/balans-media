import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { assignStudioReleases, loadStudioSlots } from "@/app/studio/library-planning-actions";
import { SchedulePlanningDialog } from "@/components/schedule/schedule-planning-dialog";
import { ScheduleSlotPicker } from "@/components/schedule/schedule-slot-picker";
import { Button } from "@/components/ui/button";
import { displayDate, shiftDate, weekStart } from "@/lib/publications";
import { defaultGroupSelection, groupSelectionCanSubmit } from "@/lib/schedule-grouping";
import type { Platform } from "@/lib/studio";
import type { LibraryItem } from "@/lib/studio-library";

type Week = Awaited<ReturnType<typeof loadStudioSlots>>;
const shortDate = (date: string) => displayDate(date, { day: "numeric", month: "short" });

export function StudioSlotDialog({ userId, item, platforms, zone, onClose, onSaved }: {
  userId: string; item: LibraryItem; platforms: Platform[]; zone: string;
  onClose: () => void; onSaved: (when: string) => void;
}) {
  const router = useRouter();
  const [request, setRequest] = useState<{ start?: string }>({});
  const [data, setData] = useState<Week>();
  const [key, setKey] = useState("");
  const [selected, setSelected] = useState(new Set<string>());
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const pending = useRef(false);
  const option = (value: string) => data?.options.find(({ target }) => target.date + ":" + target.slot.id === value);
  const active = option(key);
  const chosen = active?.assignment.assignable.filter((row) => selected.has(row.id)) ?? [];

  useEffect(() => {
    let cancelled = false;
    loadStudioSlots(userId, item.id, request.start).then((week) => {
      if (!cancelled) setData(week);
    }).catch(() => {
      if (!cancelled) setError("Не удалось загрузить график. Проверьте соединение и готовность материала.");
    });
    return () => { cancelled = true; };
  }, [userId, item.id, request]);

  function showWeek(start?: string) {
    setKey("");
    setError("");
    setData(undefined);
    setRequest({ start });
  }

  async function save() {
    if (!active || !data || pending.current || !groupSelectionCanSubmit(chosen)) return;
    pending.current = true;
    setSaving(true);
    setError("");
    try {
      const { date, slot } = active.target;
      const result = await assignStudioReleases(userId, {
        item: item.id, date, slot: slot.id, version: data.revision,
        choices: chosen.map((row) => row.id.startsWith("new-")
          ? { platform: row.platform_key, id: null, revision: null }
          : { platform: row.platform_key, id: row.id, revision: row.revision }),
      });
      if (result.error) { setError(result.error); return; }
      onSaved(`${shortDate(date)}, ${slot.time} ${zone}`);
      router.refresh();
    } catch {
      setError("Не удалось подтвердить назначение. Обновите график и проверьте статус.");
    } finally {
      pending.current = false;
      setSaving(false);
    }
  }

  return <SchedulePlanningDialog id="studio-planning" title="Назначить в график" description={item.title}
    busy={saving} onClose={onClose} footer={<>
      {error && <div className="w-full">
        <p role="alert" className="form-error">{error}</p>
        <Button variant="outline" onClick={() => showWeek(request.start)}>Обновить график</Button>
      </div>}
      <Button variant="ghost" disabled={saving} onClick={onClose}>Отмена</Button>
      <Button disabled={saving || !groupSelectionCanSubmit(chosen)} onClick={save}>
        {saving ? "Сохраняем…" : chosen.length ? `Назначить · ${chosen.length}` : "Назначить"}
      </Button>
    </>}>
    {data ? <>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <Button variant="outline" disabled={saving || data.week <= weekStart(data.today)}
          onClick={() => showWeek(shiftDate(data.week, -7))}>Назад</Button>
        <span className="text-sm" role="status">{shortDate(data.week)} — {shortDate(shiftDate(data.week, 6))} · {zone}</span>
        <Button variant="outline" disabled={saving} onClick={() => showWeek(shiftDate(data.week, 7))}>Вперёд</Button>
      </div>
      <p className="mb-3 text-sm text-muted-foreground">{item.reserved
        ? "Выберите слот для выпусков из резерва."
        : "Для выбранных площадок будут созданы выпуски этого материала."}</p>
      <ScheduleSlotPicker targets={data.options} value={key} busy={saving} selected={selected}
        platformName={(id) => platforms.find((p) => p.key === id)?.label ?? id}
        onChange={(value) => {
          const next = option(value);
          setKey(value);
          setSelected(new Set(next ? defaultGroupSelection(next.assignment) : []));
          setError("");
        }}
        onToggle={(id) => {
          const next = new Set(selected);
          if (next.has(id)) next.delete(id);
          else next.add(id);
          setSelected(next);
        }} />
    </> : !error && <p role="status">Загружаем график…</p>}
  </SchedulePlanningDialog>;
}

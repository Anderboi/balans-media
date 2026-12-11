import { Plus } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import type { GroupAssignment, MaterialGroup } from "@/lib/schedule-grouping";
import { SchedulePickerReleases } from "./schedule-picker-releases";
import { matchesScheduleSearch, ScheduleSearch } from "./schedule-search";

export type ReserveMaterialOption = {
  group: MaterialGroup;
  assignment: GroupAssignment;
  freeLabels: string[];
  existingLabels: string[];
};

export function ScheduleReservePicker({ options, value, onChange, selected, onToggle, onAddReadyVideo, busy }: {
  options: ReserveMaterialOption[];
  value: string;
  onChange: (value: string) => void;
  selected: ReadonlySet<string>;
  onToggle: (id: string) => void;
  onAddReadyVideo?: () => void;
  busy: boolean;
}) {
  const [query, setQuery] = useState("");
  const active = options.find((option) => option.group.itemId === value);
  const matches = options.filter(({ group, freeLabels }) => matchesScheduleSearch(query, [group.title, ...freeLabels]));

  return <>
    {options.length > 0 && <ScheduleSearch label="Поиск материалов" placeholder="Название или площадка"
      value={query} onChange={setQuery} disabled={busy} />}
    {options.length ? <div className="schedule-picker-layout mt-3">
      <div role="radiogroup" aria-label="Подходящие материалы" className="schedule-picker-options">
        {matches.map(({ group, freeLabels }) => <label key={group.itemId} className="schedule-picker-option">
          <input type="radio" name="schedule-reserve-material" checked={value === group.itemId} disabled={busy}
            onChange={() => onChange(group.itemId)} />
          <span className="min-w-0">
            <span className="block font-medium">{group.title}</span>
            <span className="schedule-picker-detail">{freeLabels.join(" · ")}</span>
          </span>
        </label>)}
        {!matches.length && <p className="schedule-picker-detail p-3" role="status">По этому запросу ничего не найдено.</p>}
      </div>
      <div className="schedule-picker-summary">
        {active ? <>
          <p className="mb-2 break-words text-sm font-medium">{active.group.title}</p>
          <SchedulePickerReleases releases={active.assignment.assignable} selected={selected} onToggle={onToggle} busy={busy} />
          {active.existingLabels.length > 0 && <p className="schedule-picker-detail mt-2">
            Уже в слоте · {active.existingLabels.join(" · ")}
          </p>}
          {active.assignment.plan.incompatible.length > 0 && <p className="schedule-picker-detail mt-1">
            Несовместимые выпуски · {active.assignment.plan.incompatible.length}
          </p>}
        </> : <p className="text-sm text-muted-foreground">Выберите материал, чтобы уточнить площадки.</p>}
      </div>
    </div> : <p className="schedule-picker-empty">В резерве нет подходящих выпусков.</p>}
    {onAddReadyVideo && <Button className="mt-3" variant="outline" disabled={busy} onClick={onAddReadyVideo}>
      <Plus size={16} aria-hidden="true" />Добавить готовый ролик
    </Button>}
  </>;
}

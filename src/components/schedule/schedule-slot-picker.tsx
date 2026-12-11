import { CalendarDays } from "lucide-react";
import { displayDate, type PublicationEntry } from "@/lib/publications";
import { publicationLabel } from "@/lib/publication-methods";
import type { ScheduleSlot } from "@/lib/schedule-template";
import { SchedulePickerReleases } from "./schedule-picker-releases";

export type ScheduleSlotPickerTarget = {
  date: string;
  slot: Pick<ScheduleSlot, "id" | "day" | "time" | "title">;
  compatible: PublicationEntry[];
  coveredTargets: number;
  totalTargets: number;
  incompatibleCount: number;
};

export function ScheduleSlotPicker({ targets, value, onChange, selected, onToggle, busy }: {
  targets: ScheduleSlotPickerTarget[];
  value: string;
  onChange: (value: string) => void;
  selected: ReadonlySet<string>;
  onToggle: (id: string) => void;
  busy: boolean;
}) {
  const keyFor = (target: ScheduleSlotPickerTarget) => target.date + ":" + target.slot.id;
  const active = targets.find((target) => keyFor(target) === value);
  const days = new Map<string, ScheduleSlotPickerTarget[]>();
  for (const target of targets) {
    const day = days.get(target.date) ?? [];
    day.push(target);
    days.set(target.date, day);
  }

  if (!targets.length) return <div className="schedule-picker-empty">
    <CalendarDays size={22} aria-hidden="true" />
    <p>На этой неделе нет подходящих свободных слотов.</p>
    <p className="text-xs text-muted-foreground">На другой неделе могут быть свободные места.</p>
  </div>;

  return <div className="schedule-picker-layout">
    <div role="radiogroup" aria-label="Подходящие слоты" className="schedule-picker-options">
      {[...days].map(([date, day]) => <div className="schedule-picker-day" key={date}>
        <h3>{displayDate(date, { weekday: "long", day: "numeric", month: "long" })}</h3>
        {day.map((target) => {
          const key = keyFor(target);
          const places = [...new Set(target.compatible.map((release) =>
            publicationLabel(release.platform_key, release.publication_method, release.platform.label)))];
          return <label key={key} className="schedule-picker-option">
            <input type="radio" name="schedule-slot-target" value={key} checked={key === value} disabled={busy} onChange={() => onChange(key)} />
            <time>{target.slot.time}</time>
            <span className="min-w-0">
              <span className="block font-medium">{target.slot.title}</span>
              <span className="schedule-picker-detail">{places.join(" · ")}</span>
            </span>
          </label>;
        })}
      </div>)}
    </div>
    <div className="schedule-picker-summary">
      {active ? <>
        <SchedulePickerReleases releases={active.compatible} selected={selected} onToggle={onToggle} busy={busy} />
        {active.coveredTargets < active.totalTargets && <p className="schedule-picker-detail mt-2">
          Подходит для {active.coveredTargets} из {active.totalTargets} площадок слота.
        </p>}
        {active.incompatibleCount > 0 && <p className="schedule-picker-detail mt-1">Несовместимые выпуски · {active.incompatibleCount}</p>}
      </> : <p className="text-sm text-muted-foreground">Выберите слот, чтобы уточнить площадки.</p>}
    </div>
  </div>;
}

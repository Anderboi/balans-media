import { CalendarDays } from "lucide-react";
import { displayDate } from "@/lib/publications";
import { publicationLabel } from "@/lib/publication-methods";
import type { GroupTargetOption } from "@/lib/schedule-grouping";
import { SchedulePickerReleases } from "./schedule-picker-releases";

export function ScheduleSlotPicker({ targets, value, onChange, selected, onToggle, busy, platformName }: {
  targets: GroupTargetOption[];
  value: string;
  onChange: (value: string) => void;
  selected: ReadonlySet<string>;
  onToggle: (id: string) => void;
  busy: boolean;
  platformName: (key: string) => string;
}) {
  const keyFor = ({ target }: GroupTargetOption) => target.date + ":" + target.slot.id;
  const active = targets.find((target) => keyFor(target) === value);
  const days = new Map<string, GroupTargetOption[]>();
  for (const option of targets) {
    const { date } = option.target;
    const day = days.get(date) ?? [];
    day.push(option);
    days.set(date, day);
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
        {day.map((option) => {
          const key = keyFor(option);
          const { slot } = option.target;
          const places = [...new Set(option.assignment.assignable.map((release) =>
            publicationLabel(release.platform_key, release.publication_method, release.platform.label)))];
          return <label key={key} className="schedule-picker-option">
            <input type="radio" name="schedule-slot-target" value={key} checked={key === value} disabled={busy} onChange={() => onChange(key)} />
            <time>{slot.time}</time>
            <span className="min-w-0">
              <span className="block font-medium">{slot.title}</span>
              <span className="schedule-picker-detail">{places.join(" · ")}</span>
            </span>
          </label>;
        })}
      </div>)}
    </div>
    <div className="schedule-picker-summary">
      {active ? <SchedulePickerReleases assignment={active.assignment} selected={selected}
        onToggle={onToggle} busy={busy} platformName={platformName} />
        : <p className="text-sm text-muted-foreground">Выберите слот, чтобы уточнить площадки.</p>}
    </div>
  </div>;
}

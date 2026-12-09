import { Button } from "@/components/ui/button";
import { displayDate } from "@/lib/publications";
import { weekdays, type ScheduleSlot } from "@/lib/schedule-template";

export type ScheduleSlotTarget = {
  date: string;
  slot: Pick<ScheduleSlot, "id" | "day" | "time" | "title">;
};

type ScheduleSlotPickerProps = {
  targets: ScheduleSlotTarget[];
  value: string;
  onChange: (value: string) => void;
  onConfirm: () => void;
  busy: boolean;
  error?: string;
};

const shortDate = { day: "numeric", month: "short" } as const;

export function ScheduleSlotPicker({ targets, value, onChange, onConfirm, busy, error }: ScheduleSlotPickerProps) {
  return <div className="rounded-card border border-border bg-muted/30 p-3">
    <p className="text-xs font-medium text-muted-foreground">Куда перенести</p>
    {targets.length ? <>
      <select aria-label="Подходящие слоты" value={value} disabled={busy}
        onChange={(event) => onChange(event.target.value)}
        className="mt-1 w-full min-w-0 rounded-control border border-input bg-card px-2.5 py-2 text-sm text-foreground">
        <option value="">Выберите слот</option>
        {targets.map(({ slot, date }) => <option value={slot.id} key={slot.id}>
          {weekdays[slot.day]} · {displayDate(date, shortDate)} · {slot.time} · {slot.title}
        </option>)}
      </select>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <Button variant="default" disabled={!value || busy} onClick={onConfirm}>Перенести</Button>
      </div>
    </> : <p className="mt-1 text-sm text-muted-foreground">На этой неделе нет подходящих свободных слотов</p>}
    {error && <p className="form-error mt-2" role="alert">{error}</p>}
  </div>;
}

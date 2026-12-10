import { Button } from "@/components/ui/button";
import type { PublicationEntry } from "@/lib/publications";
import { publicationLabel } from "@/lib/publication-methods";

type ScheduleReservePickerProps = {
  entries: PublicationEntry[];
  value: string;
  onChange: (value: string) => void;
  onConfirm: () => void;
  busy: boolean;
  error?: string;
};

export function ScheduleReservePicker({ entries, value, onChange, onConfirm, busy, error }: ScheduleReservePickerProps) {
  return <div className="rounded-control border border-border bg-card p-2">
    <p className="text-xs font-medium text-muted-foreground">Кого назначить</p>
    {entries.length ? <>
      <select aria-label="Подходящие выпуски" value={value} disabled={busy}
        onChange={(event) => onChange(event.target.value)}
        className="mt-1 w-full min-w-0 rounded-control border border-input bg-card px-2 py-1.5 text-sm text-foreground">
        <option value="">Выберите выпуск</option>
        {entries.map((entry) => <option value={entry.id} key={entry.id}>
          {entry.material.title} · {publicationLabel(entry.platform_key, entry.publication_method, entry.platform.label)}
        </option>)}
      </select>
      <div className="mt-1.5">
        <Button variant="default" disabled={!value || busy} onClick={onConfirm}>Назначить</Button>
      </div>
    </> : <p className="mt-1 text-sm text-muted-foreground">В резерве нет подходящих выпусков</p>}
    {error && <p className="form-error mt-1.5" role="alert">{error}</p>}
  </div>;
}

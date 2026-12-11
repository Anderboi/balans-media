import { Button } from "@/components/ui/button";
import { publicationLabel } from "@/lib/publication-methods";
import { releaseCountLabel, type GroupAssignment, type MaterialGroup } from "@/lib/schedule-grouping";
import { cn } from "@/lib/utils";

export type ReserveMaterialOption = {
  group: MaterialGroup;
  assignment: GroupAssignment;
  freeLabels: string[];
  existingLabels: string[];
};

type ScheduleReservePickerProps = {
  options: ReserveMaterialOption[];
  value: string;
  onChange: (value: string) => void;
  selected: ReadonlySet<string>;
  onToggle: (id: string) => void;
  onConfirm: () => void;
  onAddReadyVideo?: () => void;
  busy: boolean;
  error?: string;
};

export function ScheduleReservePicker({
  options, value, onChange, selected, onToggle, onConfirm, onAddReadyVideo, busy, error,
}: ScheduleReservePickerProps) {
  const active = options.find((option) => option.group.itemId === value);
  const selectedPlatforms = new Set(active?.assignment.assignable
    .filter((release) => selected.has(release.id))
    .map((release) => release.platform_key) ?? []);
  return <div className="rounded-control border border-border bg-card p-2">
    {onAddReadyVideo && <Button variant="outline" className="mb-2" disabled={busy} onClick={onAddReadyVideo}>
      Добавить готовый ролик
    </Button>}
    <p className="text-xs font-medium text-muted-foreground">Из резерва</p>
    {options.length ? <>
      <select aria-label="Подходящие материалы" value={value} disabled={busy}
        onChange={(event) => onChange(event.target.value)}
        className="mt-1 w-full min-w-0 rounded-control border border-input bg-card px-2 py-1.5 text-sm text-foreground">
        <option value="">Выберите материал</option>
        {options.map((option) => <option value={option.group.itemId} key={option.group.itemId}>
          {option.group.title} · {releaseCountLabel(option.assignment.assignable.length)}
        </option>)}
      </select>
      {active && <div className="mt-1.5 rounded-control border border-border bg-muted/20 p-2">
        <p className="text-[11px] text-muted-foreground">
          Свободные площадки: {active.freeLabels.join(", ") || "нет"}
        </p>
        {active.existingLabels.length > 0 && <p className="mt-0.5 text-[11px] text-muted-foreground">
          Уже в слоте: {active.existingLabels.join(", ")}. Эти выпуски не заменяются.
        </p>}
        <ul className="mt-1 space-y-1">
          {active.assignment.assignable.map((release) => {
            const checked = selected.has(release.id);
            const duplicate = !checked && selectedPlatforms.has(release.platform_key);
            return <li key={release.id}>
              <label className={cn("flex items-start gap-2 text-xs", duplicate ? "text-muted-foreground" : "text-foreground")}>
                <input type="checkbox" checked={checked} disabled={busy || duplicate}
                  onChange={() => onToggle(release.id)} className="mt-0.5 size-4 shrink-0 accent-[var(--terra)]" />
                <span className="min-w-0 break-words">
                  {publicationLabel(release.platform_key, release.publication_method, release.platform.label)}
                  {duplicate && <span className="block text-[11px] text-muted-foreground">Площадка уже выбрана другим выпуском</span>}
                </span>
              </label>
            </li>;
          })}
        </ul>
        {active.assignment.plan.incompatible.length > 0 && <p className="mt-1 text-[11px] text-muted-foreground">
          Не подходят: {releaseCountLabel(active.assignment.plan.incompatible.length)}.
        </p>}
      </div>}
      <div className="mt-1.5">
        <Button variant="default" disabled={!active || !selected.size || busy} onClick={onConfirm}>
          {busy ? "Назначаем…" : `Назначить${selected.size ? ` · ${releaseCountLabel(selected.size)}` : ""}`}
        </Button>
      </div>
    </> : <p className="mt-1 text-sm text-muted-foreground">В резерве нет подходящих выпусков</p>}
    {error && <p className="form-error mt-1.5" role="alert">{error}</p>}
  </div>;
}

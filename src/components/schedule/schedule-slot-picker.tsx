import { Button } from "@/components/ui/button";
import { displayDate, type PublicationEntry } from "@/lib/publications";
import { publicationLabel } from "@/lib/publication-methods";
import { releaseCountLabel } from "@/lib/schedule-grouping";
import { weekdays, type ScheduleSlot } from "@/lib/schedule-template";
import { cn } from "@/lib/utils";

export type ScheduleSlotPickerTarget = {
  date: string;
  slot: Pick<ScheduleSlot, "id" | "day" | "time" | "title">;
  compatible: PublicationEntry[];
  coveredTargets: number;
  totalTargets: number;
  incompatibleCount: number;
};

type ScheduleSlotPickerProps = {
  targets: ScheduleSlotPickerTarget[];
  value: string;
  onChange: (value: string) => void;
  selected: ReadonlySet<string>;
  onToggle: (id: string) => void;
  onConfirm: () => void;
  busy: boolean;
  error?: string;
  actionLabel?: string;
  emptyText?: string;
};

function targetTitle(target: ScheduleSlotPickerTarget) {
  return `${weekdays[target.slot.day]} · ${displayDate(target.date, { day: "numeric", month: "long" })} · ${target.slot.time}`;
}

function availableLabel(covered: number, total: number) {
  if (total === 1) return `${covered} из 1 площадки доступна`;
  if (covered === 1) return `1 из ${total} площадок доступна`;
  return `${covered} из ${total} площадок доступны`;
}

export function targetOptionKey(target: ScheduleSlotPickerTarget) {
  return `${target.date}:${target.slot.id}`;
}

export function ScheduleSlotPicker({
  targets, value, onChange, selected, onToggle, onConfirm, busy, error,
  actionLabel = "Перенести", emptyText = "На этой неделе нет подходящих свободных слотов",
}: ScheduleSlotPickerProps) {
  const active = targets.find((target) => targetOptionKey(target) === value);
  const selectedPlatforms = new Set(active?.compatible
    .filter((release) => selected.has(release.id))
    .map((release) => release.platform_key) ?? []);
  return <div className="rounded-card border border-border bg-muted/30 p-3">
    <p className="text-xs font-medium text-muted-foreground">Куда перенести</p>
    {targets.length ? <>
      <ul role="radiogroup" aria-label="Подходящие слоты" className="mt-1 space-y-1.5">
        {targets.map((target) => {
          const key = targetOptionKey(target);
          const checked = key === value;
          return <li key={key}>
            <label className={cn("flex cursor-pointer items-start gap-2 rounded-control border p-2 transition-colors",
              checked ? "border-foreground bg-card ring-1 ring-inset ring-foreground/20" : "border-border bg-card/60 hover:bg-card")}>
              <input type="radio" name="schedule-slot-target" value={key} checked={checked} disabled={busy}
                onChange={() => onChange(key)} className="mt-1 size-4 shrink-0 accent-[var(--terra)]" />
              <span className="min-w-0">
                <span className="block text-sm font-medium text-foreground">{targetTitle(target)}</span>
                <span className="block text-xs text-foreground">{target.slot.title}</span>
                <span className="mt-0.5 block text-xs text-muted-foreground">
                  {availableLabel(target.coveredTargets, target.totalTargets)} · {releaseCountLabel(target.compatible.length)}
                </span>
              </span>
            </label>
          </li>;
        })}
      </ul>
      {active && <div className="mt-2 rounded-control border border-border bg-card p-2">
        <p className="text-xs font-medium text-foreground">Выпуски для переноса</p>
        <ul className="mt-1 space-y-1">
          {active.compatible.map((release) => {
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
        <p className="mt-1 text-[11px] text-muted-foreground">
          Выбрано: {releaseCountLabel(selected.size)}
          {active.incompatibleCount > 0 && ` · ещё ${releaseCountLabel(active.incompatibleCount)} не подходят`}
        </p>
      </div>}
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <Button variant="default" disabled={!active || !selected.size || busy} onClick={onConfirm}>
          {busy ? "Переносим…" : `${actionLabel}${selected.size ? ` · ${releaseCountLabel(selected.size)}` : ""}`}
        </Button>
      </div>
    </> : <p className="mt-1 text-sm text-muted-foreground">{emptyText}</p>}
    {error && <p className="form-error mt-2" role="alert">{error}</p>}
  </div>;
}

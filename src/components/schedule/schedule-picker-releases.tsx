import { LockKeyhole } from "lucide-react";
import { publicationLabel } from "@/lib/publication-methods";
import { groupPlanReasonLabel, type GroupAssignment } from "@/lib/schedule-grouping";

export function SchedulePickerReleases({ assignment, selected, busy, onToggle, platformName }: {
  assignment: GroupAssignment;
  selected: ReadonlySet<string>;
  busy: boolean;
  onToggle: (id: string) => void;
  platformName: (key: string) => string;
}) {
  const { assignable, already, plan } = assignment;
  const selectedPlatforms = new Set(assignable.filter(({ id }) => selected.has(id)).map(({ platform_key }) => platform_key));
  const filled = new Set([...already.map(({ platform_key }) => platform_key), ...plan.occupied.map(({ platformKey }) => platformKey)]);
  const incompatible = plan.incompatible.filter(({ release, reason }) => reason !== "position_occupied" || !filled.has(release.platform_key));

  return <>
    <fieldset className="schedule-picker-releases">
      <legend>Выберите площадки</legend>
      <div className="flex flex-wrap gap-1.5">
        {assignable.map((release) => {
          const checked = selected.has(release.id);
          const duplicate = !checked && selectedPlatforms.has(release.platform_key);
          return <label key={release.id} className="schedule-picker-platform">
            <input type="checkbox" checked={checked} disabled={busy || duplicate} onChange={() => onToggle(release.id)} />
            <span>{publicationLabel(release.platform_key, release.publication_method, release.platform.label)}</span>
            {duplicate && <span className="sr-only">Уже выбран другой выпуск для этой площадки</span>}
          </label>;
        })}
      </div>
    </fieldset>
    {plan.occupied.length > 0 && <div className="schedule-picker-occupied">
      <h3><LockKeyhole size={14} aria-hidden="true" />Занятые площадки</h3>
      <ul>
        {plan.occupied.map(({ platformKey, status }) => {
          const target = plan.targets.find((candidate) => candidate.platformKey === platformKey);
          const label = publicationLabel(platformKey, target?.method, platformName(platformKey));
          return <li key={platformKey}><span>{label}</span> · {status === "published" ? "выпуск опубликован" : "выпуск уже назначен"}</li>;
        })}
      </ul>
    </div>}
    {already.length > 0 && <p className="schedule-picker-detail mt-2">
      Уже в этом слоте · {already.map((release) =>
        publicationLabel(release.platform_key, release.publication_method, release.platform.label)).join(", ")}
    </p>}
    {incompatible.length > 0 && <ul className="schedule-picker-detail mt-2 space-y-1" aria-label="Недоступные выпуски">
      {incompatible.map(({ release, reason }) => <li key={release.id}>
        {publicationLabel(release.platform_key, release.publication_method, release.platform.label)} · {groupPlanReasonLabel(reason)}
      </li>)}
    </ul>}
  </>;
}

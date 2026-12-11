import { publicationLabel } from "@/lib/publication-methods";
import type { PublicationEntry } from "@/lib/publications";

export function SchedulePickerReleases({ releases, selected, busy, onToggle }: {
  releases: PublicationEntry[];
  selected: ReadonlySet<string>;
  busy: boolean;
  onToggle: (id: string) => void;
}) {
  const selectedPlatforms = new Set(releases.filter(({ id }) => selected.has(id)).map(({ platform_key }) => platform_key));
  return <fieldset className="schedule-picker-releases">
    <legend>Площадки</legend>
    <div className="flex flex-wrap gap-1.5">
      {releases.map((release) => {
        const checked = selected.has(release.id);
        const duplicate = !checked && selectedPlatforms.has(release.platform_key);
        return <label key={release.id} className="schedule-picker-platform">
          <input type="checkbox" checked={checked} disabled={busy || duplicate} onChange={() => onToggle(release.id)} />
          <span>{publicationLabel(release.platform_key, release.publication_method, release.platform.label)}</span>
          {duplicate && <span className="sr-only">Уже выбран другой выпуск для этой площадки</span>}
        </label>;
      })}
    </div>
  </fieldset>;
}

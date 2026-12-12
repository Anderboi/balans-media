import { publicationLabel } from "./publication-methods.ts";
import { shiftDate, type PublicationEntry } from "./publications.ts";
import { slotCompletion } from "./schedule-completion.ts";
import { fitsSlot, slotTargetFor, type ScheduleSlot } from "./schedule-template.ts";

export type AutofillRelease = {
  id: string;
  revision: number;
  title: string;
  label: string;
};

export type AutofillPosition = {
  id: string;
  date: string;
  slot: string;
  slotTitle: string;
  time: string;
  label: string;
  candidateIds: string[];
  suggestedId?: string;
};

export type AutofillPreview = {
  week: string;
  templateRevision: number;
  positions: AutofillPosition[];
  releases: AutofillRelease[];
  pinnedCount: number;
  readyCount: number;
  drafts: number;
};

export type AutofillSelection = Partial<Record<string, string>>;

type Position = {
  slot: ScheduleSlot;
  date: string;
  platform: string;
  candidates: PublicationEntry[];
};

export function planScheduleAutofill(
  week: string, today: string, slots: ScheduleSlot[], entries: PublicationEntry[],
): Omit<AutofillPreview, "templateRevision"> {
  const end = shiftDate(week, 6);
  const pinnedCount = entries.filter((entry) => entry.is_pinned && entry.status === "scheduled"
    && entry.scheduled_on && entry.scheduled_on >= week && entry.scheduled_on <= end).length;
  const reserve = entries.filter((entry) => entry.status === "reserve" && !entry.is_pinned);
  const ready = reserve.filter((entry) => entry.material.status === "ready")
    .sort((a, b) => (a.created_at ?? "").localeCompare(b.created_at ?? "") || a.id.localeCompare(b.id));
  const positions: Position[] = [];

  const targets = [...slots].sort((a, b) =>
    a.day - b.day || a.time.localeCompare(b.time) || a.id.localeCompare(b.id));
  for (const slot of targets) {
    const date = shiftDate(week, slot.day);
    if (date < today) continue;
    const completion = slotCompletion(slot, date, entries);
    const existing = new Set(completion.entries.map(({ item_id }) => item_id));
    const free = new Set(completion.freePlatforms);
    const eligible = ready.filter((entry) => free.has(entry.platform_key) &&
      fitsSlot(slot, date, entry.material.format, entry.platform_key, entry.publication_method ?? null));
    const coverage = new Map<string, Set<string>>();
    for (const entry of eligible) {
      const platforms = coverage.get(entry.item_id) ?? new Set();
      platforms.add(entry.platform_key);
      coverage.set(entry.item_id, platforms);
    }
    for (const platform of completion.freePlatforms) {
      const candidates = eligible.filter((entry) => entry.platform_key === platform)
        .sort((a, b) => Number(existing.has(b.item_id)) - Number(existing.has(a.item_id))
          || (coverage.get(b.item_id)?.size ?? 0) - (coverage.get(a.item_id)?.size ?? 0));
      if (candidates.length) positions.push({ slot, date, platform, candidates });
    }
  }

  const selected = new Map<Position, PublicationEntry>();
  const used = new Map<string, Position>();

  // Prefer free candidates to keep groups together. If every candidate is
  // already used, look for a swap so a flexible slot does not block another.
  function match(position: Position, seen = new Set<Position>()): boolean {
    if (seen.has(position)) return false;
    seen.add(position);
    const entry = position.candidates.find((candidate) => !used.has(candidate.id))
      ?? position.candidates.find((candidate) => {
        const previous = used.get(candidate.id);
        return previous && match(previous, seen);
      });
    if (!entry) return false;
    selected.set(position, entry);
    used.set(entry.id, position);
    return true;
  }
  for (const position of positions) match(position);

  const available = new Map<string, AutofillRelease>();
  const editable = positions.map((position): AutofillPosition => {
    const { slot, date, platform, candidates } = position;
    for (const entry of candidates) {
      if (available.has(entry.id)) continue;
      available.set(entry.id, {
        id: entry.id, revision: entry.revision, title: entry.material.title,
        label: publicationLabel(entry.platform_key, entry.publication_method, entry.platform.label),
      });
    }
    return {
      id: `${slot.id}:${platform}`, date, slot: slot.id, slotTitle: slot.title, time: slot.time,
      label: publicationLabel(platform, slotTargetFor(slot, platform)?.method, candidates[0].platform.label),
      candidateIds: candidates.map(({ id }) => id), suggestedId: selected.get(position)?.id,
    };
  });
  return { week, positions: editable, releases: [...available.values()], pinnedCount, readyCount: ready.length, drafts: reserve.length - ready.length };
}

export function initialAutofillSelection(positions: AutofillPosition[]): AutofillSelection {
  return Object.fromEntries(positions.map(({ id, suggestedId }) => [id, suggestedId]));
}

export function assignedAutofillPositions(positions: AutofillPosition[], selection: AutofillSelection) {
  const assigned = new Map<string, AutofillPosition>();
  for (const position of positions) {
    const id = selection[position.id];
    if (id) assigned.set(id, position);
  }
  return assigned;
}

/** A release already assigned elsewhere can move into an empty position or swap with a compatible release. */
function canReplace(position: AutofillPosition, previous?: string, source?: AutofillPosition) {
  return !source || source.id === position.id || !previous || source.candidateIds.includes(previous);
}

export function canDropAutofillRelease(
  target: AutofillPosition, selection: AutofillSelection, source: AutofillPosition, id: string,
) {
  return source.id !== target.id && selection[source.id] === id
    && target.candidateIds.includes(id) && canReplace(target, selection[target.id], source);
}

export function autofillChoices(position: AutofillPosition, selection: AutofillSelection, assigned: ReturnType<typeof assignedAutofillPositions>) {
  return position.candidateIds.flatMap((id) => {
    const source = assigned.get(id);
    return canReplace(position, selection[position.id], source)
      ? [{ id, source: source?.id === position.id ? undefined : source }]
      : [];
  });
}

export function editAutofillSelection(
  positions: AutofillPosition[], selection: AutofillSelection, position: AutofillPosition, id: string,
): AutofillSelection {
  const previous = selection[position.id];
  if ((id || undefined) === previous) return selection;
  if (!id) return { ...selection, [position.id]: undefined };
  if (!position.candidateIds.includes(id)) return selection;
  const source = assignedAutofillPositions(positions, selection).get(id);
  if (!canReplace(position, previous, source)) return selection;
  return { ...selection, ...(source && { [source.id]: previous }), [position.id]: id };
}

export function autofillAssignments(preview: AutofillPreview, selection: AutofillSelection) {
  const releases = new Map(preview.releases.map((release) => [release.id, release]));
  return preview.positions.flatMap(({ id, date, slot }) => {
    const release = releases.get(selection[id] ?? "");
    return release ? [{ id: release.id, revision: release.revision, date, slot }] : [];
  });
}

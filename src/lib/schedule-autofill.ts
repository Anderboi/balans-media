import { publicationLabel } from "./publication-methods.ts";
import { shiftDate, type PublicationEntry } from "./publications.ts";
import { slotCompletion } from "./schedule-completion.ts";
import { fitsSlot, slotTargetFor, type ScheduleSlot } from "./schedule-template.ts";

export type AutofillRelease = {
  origin?: { date: string; slot: string; time: string; title: string };
  id: string;
  revision: number;
  title: string;
  label: string;
};

export type AutofillPosition = {
  redistribute?: boolean;
  missed?: boolean;
  quota?: { key: string; capacity: number };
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
  revisions?: number[];
  missedCount?: number;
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
  week: string, today: string, slots: ScheduleSlot[], entries: PublicationEntry[], redistribute = false,
  following: ScheduleSlot[][] = [], missed = false, dailyLimit = 0,
): Omit<AutofillPreview, "templateRevision"> {
  const end = shiftDate(week, 6 + following.length * 7);
  const targets = [slots, ...following].flatMap((template, index) => template.map((slot) =>
    ({ slot, date: shiftDate(week, index * 7 + slot.day) })))
    .sort((a, b) => a.date.localeCompare(b.date) || a.slot.time.localeCompare(b.slot.time) || a.slot.id.localeCompare(b.slot.id));
  const overdue = missed ? entries.filter((entry) =>
    entry.status === "scheduled" && entry.scheduled_on && entry.scheduled_on < today) : [];
  const pinnedCount = missed ? overdue.filter((entry) => entry.is_pinned).length : entries.filter((entry) => entry.is_pinned && entry.status === "scheduled"
    && entry.scheduled_on && entry.scheduled_on >= week && entry.scheduled_on <= end).length;
  const reserve = missed ? [] : entries.filter((entry) => entry.status === "reserve" && !entry.is_pinned);
  const ready = reserve.filter((entry) => entry.material.status === "ready")
    .sort((a, b) => (a.created_at ?? "").localeCompare(b.created_at ?? "") || a.id.localeCompare(b.id));
  const movable = missed ? overdue.filter((entry) => !entry.is_pinned && entry.material.status === "ready"
    && entry.schedule_slot && entry.scheduled_time).sort((a, b) => a.scheduled_on!.localeCompare(b.scheduled_on!) || a.id.localeCompare(b.id))
    : redistribute ? entries.filter((entry) =>
    entry.status === "scheduled" && !entry.is_pinned && entry.material.status === "ready"
    && entry.scheduled_on && entry.scheduled_on >= today && entry.scheduled_on >= week && entry.scheduled_on <= end
    && targets.some(({ slot, date }) => date === entry.scheduled_on && slot.id === entry.schedule_slot && slot.time === entry.scheduled_time?.slice(0, 5)
      && fitsSlot(slot, entry.scheduled_on!, entry.material.format, entry.platform_key, entry.publication_method)))
    .sort((a, b) => a.scheduled_on!.localeCompare(b.scheduled_on!)
      || a.scheduled_time!.localeCompare(b.scheduled_time!) || a.id.localeCompare(b.id)) : [];
  const movingIds = new Set(movable.map(({ id }) => id));
  const fixed = entries.filter(({ id }) => !movingIds.has(id));
  const positions: Position[] = [];

  for (const { slot, date } of targets) {
    if (date < today) continue;
    const completion = slotCompletion(slot, date, fixed);
    const existing = new Set(completion.entries.map(({ item_id }) => item_id));
    const free = new Set(completion.freePlatforms);
    const eligible = [...ready, ...movable].filter((entry) => free.has(entry.platform_key) &&
      fitsSlot(slot, date, entry.material.format, entry.platform_key, entry.publication_method ?? null));
    const coverage = new Map<string, Set<string>>();
    for (const entry of eligible) {
      const platforms = coverage.get(entry.item_id) ?? new Set();
      platforms.add(entry.platform_key);
      coverage.set(entry.item_id, platforms);
    }
    for (const platform of completion.freePlatforms) {
      const candidates = eligible.filter((entry) => entry.platform_key === platform)
        .sort((a, b) => (missed ? a.scheduled_on!.localeCompare(b.scheduled_on!) : 0)
          || Number(existing.has(b.item_id)) - Number(existing.has(a.item_id))
          || (coverage.get(b.item_id)?.size ?? 0) - (coverage.get(a.item_id)?.size ?? 0));
      if (candidates.length) positions.push({ slot, date, platform, candidates });
    }
  }

  const selected = new Map<Position, PublicationEntry>();
  const used = new Map<string, Position>();

  // Seed the matching with existing assignments. An augmenting path can
  // relocate them, but cannot leave one without a destination.
  for (const position of positions) {
    const current = position.candidates.find((entry) => entry.schedule_slot === position.slot.id
      && entry.scheduled_on === position.date && movingIds.has(entry.id));
    if (current) {
      selected.set(position, current);
      used.set(current.id, position);
    }
  }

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
  // Each successful augment adds exactly one occupied position. Existing
  // appointments above the chosen cap are protected, but cannot grow.
  const keyFor = ({ date, platform }: Position) => date + ":" + platform;
  const occupancy = new Map<string, number>();
  if (dailyLimit) for (const entry of entries) {
    if (entry.status === "reserve") continue;
    const key = (entry.scheduled_on ?? entry.published_on) + ":" + entry.platform_key;
    occupancy.set(key, (occupancy.get(key) ?? 0) + 1);
  }
  const capacity = new Map<string, number>();
  if (dailyLimit) for (const position of positions) {
    const key = keyFor(position);
    capacity.set(key, (capacity.get(key) ?? Math.max(0, dailyLimit - (occupancy.get(key) ?? 0)))
      + Number(selected.has(position)));
  }
  const full = (position: Position) => dailyLimit > 0 && (occupancy.get(keyFor(position)) ?? 0) >= dailyLimit;
  function adjust(position: Position, amount: number) {
    const key = keyFor(position);
    occupancy.set(key, (occupancy.get(key) ?? 0) + amount);
  }
  for (const position of positions) {
    if (!selected.has(position) && !full(position) && match(position)) adjust(position, 1);
  }

  // Close earlier gaps without reducing coverage or disturbing simultaneous slots.
  if (redistribute) for (const position of positions) {
    if (selected.has(position) || full(position)) continue;
    const candidate = position.candidates.find(({ id }) => {
      const source = used.get(id);
      return source && source.date + source.slot.time > position.date + position.slot.time;
    });
    if (candidate) {
      adjust(used.get(candidate.id)!, -1);
      adjust(position, 1);
      selected.delete(used.get(candidate.id)!);
      selected.set(position, candidate);
      used.set(candidate.id, position);
    }
  }

  const available = new Map<string, AutofillRelease>();
  const editable = positions.map((position): AutofillPosition => {
    const { slot, date, platform, candidates } = position;
    for (const entry of candidates) {
      if (available.has(entry.id)) continue;
      const original = movingIds.has(entry.id) && {
        slot: entry.schedule_slot!, date: entry.scheduled_on!, time: entry.scheduled_time!.slice(0, 5),
        title: targets.find(({ date, slot }) => date === entry.scheduled_on && slot.id === entry.schedule_slot)?.slot.title ?? "",
      };
      available.set(entry.id, {
        ...(original && { origin: original }),
        id: entry.id, revision: entry.revision, title: entry.material.title,
        label: publicationLabel(entry.platform_key, entry.publication_method, entry.platform.label),
      });
    }
    return {
      ...(dailyLimit > 0 && { quota: { key: keyFor(position), capacity: capacity.get(keyFor(position))! } }),
      ...(redistribute && { redistribute }), ...(missed && { missed }),
      id: (following.length ? date + ":" : "") + `${slot.id}:${platform}`, date, slot: slot.id, slotTitle: slot.title, time: slot.time,
      label: publicationLabel(platform, slotTargetFor(slot, platform)?.method, candidates[0].platform.label),
      candidateIds: candidates.map(({ id }) => id), suggestedId: selected.get(position)?.id,
    };
  });
  return { week, ...(missed && { missedCount: overdue.length }), positions: editable, releases: [...available.values()], pinnedCount, readyCount: ready.length, drafts: reserve.length - ready.length };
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

export function exceedsDailyLimit(positions: AutofillPosition[], selection: AutofillSelection) {
  const assigned = new Map<string, number>();
  for (const { id, quota } of positions) {
    if (!quota || !selection[id]) continue;
    const count = (assigned.get(quota.key) ?? 0) + 1;
    if (count > quota.capacity) return true;
    assigned.set(quota.key, count);
  }
  return false;
}

export function autofillAssignments(preview: AutofillPreview, selection: AutofillSelection) {
  const releases = new Map(preview.releases.map((release) => [release.id, release]));
  return preview.positions.flatMap(({ id, date, slot }) => {
    const release = releases.get(selection[id] ?? "");
    if (!release || (release.origin?.date === date && release.origin.slot === slot)) return [];
    return [{ id: release.id, revision: release.revision, date, slot,
      ...(release.origin && { from_date: release.origin.date, from_slot: release.origin.slot }) }];
  });
}

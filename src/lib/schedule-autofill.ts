import { publicationLabel } from "./publication-methods.ts";
import { shiftDate, type PublicationEntry } from "./publications.ts";
import { slotCompletion } from "./schedule-completion.ts";
import { fitsSlot, type ScheduleSlot } from "./schedule-template.ts";

export type AutofillAssignment = {
  id: string; revision: number; date: string; slot: string;
  slotTitle: string; time: string; itemId: string; title: string; platform: string;
};

export type AutofillPreview = {
  week: string;
  templateRevision: number;
  assignments: AutofillAssignment[];
  remainingReady: number;
  drafts: number;
};

type Position = {
  slot: ScheduleSlot;
  date: string;
  candidates: PublicationEntry[];
};

export function planScheduleAutofill(
  week: string, today: string, slots: ScheduleSlot[], entries: PublicationEntry[],
): Omit<AutofillPreview, "templateRevision"> {
  const reserve = entries.filter((entry) => entry.status === "reserve");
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
      positions.push({ slot, date, candidates });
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

  const assignments = positions.flatMap((position): AutofillAssignment[] => {
    const entry = selected.get(position);
    if (!entry) return [];
    return [{
      id: entry.id, revision: entry.revision, date: position.date, slot: position.slot.id,
      slotTitle: position.slot.title, time: position.slot.time, itemId: entry.item_id,
      title: entry.material.title, platform: publicationLabel(entry.platform_key, entry.publication_method, entry.platform.label),
    }];
  });
  return { week, assignments, remainingReady: ready.length - assignments.length, drafts: reserve.length - ready.length };
}

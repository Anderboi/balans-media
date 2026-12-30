import type { Publication, PublicationEntry } from "./publications.ts";

export type SchedulePreview =
  | { kind: "pin"; release: Publication; pinned: boolean }
  | { kind: "reserve"; releases: Publication[] };

export function inReserve<T extends Publication>(release: T): T {
  return { ...release, status: "reserve", scheduled_on: null, schedule_slot: null, scheduled_time: null, is_pinned: false, ...(release.platform_deferred ? { platform_deferred: false } : {}) };
}

// A preview never advances the revision or replaces newer data received during a refresh.
export function previewSchedule(entries: PublicationEntry[], preview?: SchedulePreview) {
  if (!preview) return entries;
  const affected = preview.kind === "pin" ? [preview.release] : preview.releases;
  const revisions = new Map(affected.map((row) => [row.id, row.revision]));
  const current = entries.filter((row) => row.status === "scheduled" && revisions.get(row.id) === row.revision);
  if (current.length !== affected.length) return entries;
  return entries.map((row) => !revisions.has(row.id) ? row :
    preview.kind === "pin" ? { ...row, is_pinned: preview.pinned } : inReserve(row));
}

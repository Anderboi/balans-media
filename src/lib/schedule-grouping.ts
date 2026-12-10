import type { GroupMoveError, GroupMoveResult, GroupPlan, GroupPlanReason } from "./publication-group.ts";
import { planPublicationGroup } from "./publication-group.ts";
import type { Publication, PublicationEntry } from "./publications.ts";
import type { ScheduleTarget } from "./schedule-completion.ts";
import type { ScheduleSlot } from "./schedule-template.ts";
import type { Format } from "./studio.ts";

/**
 * A material group is a read-only view over existing releases. It is never
 * stored: the stable key is the source `item_id` inside one workspace, and the
 * releases keep their own revisions and statuses.
 */
export type GroupPlatform = {
  key: string;
  platformKey: string;
  method: PublicationEntry["publication_method"];
  label: string;
};

export type MaterialGroup = {
  itemId: string;
  title: string;
  format: Format;
  releases: PublicationEntry[];
  /** Unique platform + method pairs, in first-seen order. */
  platformEntries: GroupPlatform[];
  /** Unique platform keys, in first-seen order. */
  platformKeys: string[];
  /** Reserve and scheduled releases: the only ones a group move may touch. */
  movable: PublicationEntry[];
  reserve: PublicationEntry[];
  scheduled: PublicationEntry[];
  published: PublicationEntry[];
  /** True only when every release of the group is published. */
  allPublished: boolean;
  status: "reserve" | "scheduled" | "published";
};

export type GroupAssignment = {
  plan: GroupPlan;
  /** Releases that can be assigned to the target right now. */
  assignable: PublicationEntry[];
  /** Releases already placed in the target position. */
  already: PublicationEntry[];
  /** Targets that still have no release from this group and are not occupied. */
  uncoveredFreePlatforms: string[];
  /** True when the group fills every free target and has no conflict. */
  fullMatch: boolean;
};

export type GroupSelectionInput = {
  /** All releases of one material, including published history. */
  releases: PublicationEntry[];
  selectedIds: string[];
  slot: ScheduleSlot;
  date: string;
  today: string;
  entries: PublicationEntry[];
};

export function pluralRu(count: number, one: string, few: string, many: string) {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}

export function releaseCountLabel(count: number) {
  return `${count} ${pluralRu(count, "выпуск", "выпуска", "выпусков")}`;
}

export function materialCountLabel(count: number) {
  return `${count} ${pluralRu(count, "материал", "материала", "материалов")}`;
}

export function platformCountLabel(count: number) {
  return `${count} ${pluralRu(count, "площадка", "площадки", "площадок")}`;
}

/** Reserve header summary: «3 материала · 6 выпусков». */
export function reserveSummary(materials: number, releases: number) {
  return `${materialCountLabel(materials)} · ${releaseCountLabel(releases)}`;
}

/**
 * Groups releases by the stable source `item_id`. Titles are never used as a
 * key: two different materials may share the same title.
 */
export function groupByMaterial(entries: readonly PublicationEntry[]): MaterialGroup[] {
  const groups = new Map<string, MaterialGroup>();
  for (const entry of entries) {
    let group = groups.get(entry.item_id);
    if (!group) {
      group = {
        itemId: entry.item_id,
        title: entry.material.title,
        format: entry.material.format,
        releases: [],
        platformEntries: [],
        platformKeys: [],
        movable: [],
        reserve: [],
        scheduled: [],
        published: [],
        allPublished: false,
        status: "reserve",
      };
      groups.set(entry.item_id, group);
    }
    group.releases.push(entry);
    const methodKey = `${entry.platform_key}:${entry.publication_method ?? ""}`;
    if (!group.platformEntries.some((candidate) => candidate.key === methodKey)) {
      group.platformEntries.push({
        key: methodKey,
        platformKey: entry.platform_key,
        method: entry.publication_method ?? null,
        label: entry.platform.label,
      });
    }
    if (!group.platformKeys.includes(entry.platform_key)) group.platformKeys.push(entry.platform_key);
  }
  for (const group of groups.values()) {
    group.reserve = group.releases.filter((entry) => entry.status === "reserve");
    group.scheduled = group.releases.filter((entry) => entry.status === "scheduled");
    group.published = group.releases.filter((entry) => entry.status === "published");
    group.movable = group.releases.filter((entry) => entry.status !== "published");
    group.allPublished = group.releases.length > 0 && group.published.length === group.releases.length;
    // A group is published only when every release is published. One scheduled
    // release keeps the whole card in the scheduled state.
    group.status = group.allPublished ? "published" : group.scheduled.length > 0 ? "scheduled" : "reserve";
  }
  return [...groups.values()];
}

export function groupReserveEntries(entries: readonly PublicationEntry[]) {
  return groupByMaterial(entries.filter((entry) => entry.status === "reserve"));
}

/** Releases of one calendar slot, grouped by material. Dates and slots never mix. */
export function groupSlotEntries(entries: readonly PublicationEntry[], slot: ScheduleSlot, date: string) {
  return groupByMaterial(entries.filter((entry) => entry.status !== "reserve"
    && entry.scheduled_on === date && entry.schedule_slot === slot.id));
}

export function materialGroup(entries: readonly PublicationEntry[], itemId: string) {
  return groupByMaterial(entries.filter((entry) => entry.item_id === itemId))[0];
}

export function groupDragId(kind: "reserve" | "slot", itemId: string, date?: string, slotId?: string) {
  return kind === "reserve"
    ? `schedule:group:${itemId}`
    : `schedule:slot:${date ?? ""}:${slotId ?? ""}:${itemId}`;
}

/**
 * Read-only plan for a concrete selection of releases. The server operation
 * re-checks everything; this function never creates missing releases.
 */
export function planGroupSelection({
  releases, selectedIds, slot, date, today, entries,
}: GroupSelectionInput): GroupAssignment {
  const plan = planPublicationGroup({ releases, selectedIds, slot, date, today, entries });
  const assignable = plan.compatible;
  const already = plan.alreadyPositioned;
  const occupied = new Set(plan.occupied.map((entry) => entry.platformKey));
  const covered = new Set([...assignable, ...already].map((entry) => entry.platform_key));
  const uncoveredFreePlatforms = plan.missingPlatforms.filter((platform) => !occupied.has(platform));
  const fullMatch = assignable.length > 0
    && plan.incompatible.length === 0
    && plan.published.length === 0
    && plan.missingIds.length === 0
    && plan.duplicateIds.length === 0
    && plan.duplicatePlatforms.length === 0
    && !plan.differentMaterials
    && plan.targets.some((target) => covered.has(target.platformKey))
    && uncoveredFreePlatforms.length === 0;
  return { plan, assignable, already, uncoveredFreePlatforms, fullMatch };
}

/** Plans the whole movable part of a group against one target slot. */
export function planGroupAssignment(input: {
  group: MaterialGroup;
  releases: PublicationEntry[];
  slot: ScheduleSlot;
  date: string;
  today: string;
  entries: PublicationEntry[];
}) {
  return planGroupSelection({
    releases: input.releases,
    selectedIds: input.group.movable.map((release) => release.id),
    slot: input.slot,
    date: input.date,
    today: input.today,
    entries: input.entries,
  });
}

/**
 * Default selection for a confirmation or manual picker: one release per
 * platform. Two methods of one platform stay visible but only one can be sent
 * because a slot has one target per platform.
 */
export function defaultGroupSelection(assignment: Pick<GroupAssignment, "assignable" | "already">) {
  const selected: string[] = [];
  const platforms = new Set<string>();
  for (const release of assignment.already) {
    if (platforms.has(release.platform_key)) continue;
    platforms.add(release.platform_key);
  }
  for (const release of assignment.assignable) {
    if (platforms.has(release.platform_key)) continue;
    platforms.add(release.platform_key);
    selected.push(release.id);
  }
  return selected;
}

export function groupSelectionCanSubmit(releases: readonly PublicationEntry[]) {
  if (!releases.length) return false;
  const ids = new Set(releases.map((release) => release.id));
  const platforms = new Set(releases.map((release) => release.platform_key));
  return ids.size === releases.length && platforms.size === releases.length;
}

/** Release IDs that a return-to-reserve operation may move. Published stays. */
export function returnableReleaseIds(group: MaterialGroup) {
  return group.scheduled.map((release) => release.id);
}

/** Applies a server response to local revisions; an error changes nothing. */
export function applyGroupMoveResult(
  updates: Readonly<Record<string, Publication>>,
  result: GroupMoveResult,
): { updates: Record<string, Publication>; error: null } | { updates: Readonly<Record<string, Publication>>; error: GroupMoveError } {
  if ("error" in result) return { updates, error: result.error };
  const next = { ...updates };
  for (const publication of result.data) next[publication.id] = publication;
  return { updates: next, error: null };
}

const reasonLabels: Record<GroupPlanReason, string> = {
  missing: "Выпуск не найден",
  published: "Опубликован — не переносится",
  status: "Недоступный статус",
  past: "Прошедшая дата",
  slot_incompatible: "Не подходит по формату, площадке или способу",
  position_occupied: "Позиция уже занята",
};

export function groupPlanReasonLabel(reason: GroupPlanReason | undefined) {
  return reason ? reasonLabels[reason] : undefined;
}

/** User-facing text for a structured group error, including the platform. */
export function groupMoveErrorMessage(
  error: GroupMoveError,
  platformLabel?: (platformKey: string) => string,
) {
  if (error.code === "position_occupied" && error.platformKey) {
    const label = platformLabel?.(error.platformKey) ?? error.platformKey;
    return `Площадка «${label}» уже занята в выбранном слоте. Обновите график и выберите другую цель.`;
  }
  if (error.code === "active_method_conflict" && error.platformKey) {
    const label = platformLabel?.(error.platformKey) ?? error.platformKey;
    return `У материала уже есть активный выпуск на площадке «${label}» с тем же способом. Обновите график.`;
  }
  return error.message;
}

export type GroupTargetOption = {
  target: ScheduleTarget;
  assignment: GroupAssignment;
  coveredTargets: number;
  totalTargets: number;
};

/** Targets that can accept at least one of the selected releases. */
export function groupTargetOptions(input: {
  targets: ScheduleTarget[];
  releases: PublicationEntry[];
  selectedIds: string[];
  today: string;
  entries: PublicationEntry[];
}): GroupTargetOption[] {
  return input.targets.flatMap((target) => {
    const assignment = planGroupSelection({
      releases: input.releases,
      selectedIds: input.selectedIds,
      slot: target.slot,
      date: target.date,
      today: input.today,
      entries: input.entries,
    });
    if (!assignment.assignable.length) return [];
    const covered = new Set([...assignment.assignable, ...assignment.already].map((release) => release.platform_key));
    return [{
      target,
      assignment,
      coveredTargets: assignment.plan.targets.filter((candidate) => covered.has(candidate.platformKey)).length,
      totalTargets: assignment.plan.targets.length,
    }];
  });
}

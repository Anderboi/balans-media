import { z } from "zod";
import { calendarDate, isPastPublicationDate, type Publication, type PublicationEntry } from "./publications.ts";
import { publicationLabel, type PublicationMethod } from "./publication-methods.ts";
import { occupiesSlotStatus } from "./schedule-slot-occupancy.ts";
import { fitsSlot, slotId, slotTargets, canPlace, type ScheduleSlot } from "./schedule-template.ts";

const revision = z.number().int().min(0).max(2_147_483_646);

export const groupMoveRequestSchema = z.object({
  publications: z.array(z.object({ id: z.uuid(), revision })).min(1).max(20),
  target: z.object({ date: calendarDate, slot: slotId }).nullable(),
  templateRevision: revision.nullable(),
}).superRefine((value, ctx) => {
  const ids = value.publications.map((entry) => entry.id);
  if (new Set(ids).size !== ids.length) {
    ctx.addIssue({ code: "custom", path: ["publications"], message: "Выпуски не должны повторяться." });
  }
  if (value.target && value.templateRevision === null) {
    ctx.addIssue({ code: "custom", path: ["templateRevision"], message: "Укажите ревизию шаблона." });
  }
});

export type GroupMoveRequest = z.infer<typeof groupMoveRequestSchema>;

export type GroupMoveErrorCode =
  | "access"
  | "invalid"
  | "not_found"
  | "mixed_materials"
  | "published"
  | "past_date"
  | "slot_incompatible"
  | "position_occupied"
  | "active_method_conflict"
  | "template_changed"
  | "release_changed"
  | "rpc_unavailable"
  | "conflict";

export type GroupMoveError = {
  code: GroupMoveErrorCode;
  message: string;
  publicationId?: string;
  platformKey?: string;
  slotId?: string;
  date?: string;
};

export type GroupMoveResult = { data: Publication[] } | { error: GroupMoveError };

const groupMoveMessages: Record<GroupMoveErrorCode, string> = {
  access: "Войдите снова.",
  invalid: "Выберите выпуски и корректный слот.",
  not_found: "Некоторые выпуски не найдены. Обновите график.",
  mixed_materials: "Выберите выпуски одного материала.",
  published: "Опубликованный выпуск нельзя перенести или вернуть в резерв.",
  past_date: "Прошедшие дни закрыты для планирования.",
  slot_incompatible: "Слот не подходит по формату, площадке, способу публикации или дню недели.",
  position_occupied: "На эту площадку в выбранном слоте уже назначен или опубликован выпуск.",
  active_method_conflict: "У этого материала уже есть активный выпуск на эту площадку с таким способом.",
  template_changed: "Шаблон изменился в другой вкладке. Обновите график.",
  release_changed: "Выпуск изменился в другой вкладке. Обновите график.",
  rpc_unavailable: "Групповое назначение недоступно: миграция 20261210150000_atomic_publication_group.sql не применена.",
  conflict: "Не удалось назначить группу. Попробуйте ещё раз.",
};

const databaseMessages: Record<string, GroupMoveErrorCode> = {
  access_denied: "access",
  invalid_request: "invalid",
  duplicate_ids: "invalid",
  duplicate_positions: "invalid",
  not_found: "not_found",
  mixed_materials: "mixed_materials",
  published: "published",
  past_date: "past_date",
  slot_incompatible: "slot_incompatible",
  position_occupied: "position_occupied",
  active_method_conflict: "active_method_conflict",
  unique_conflict: "conflict",
  template_changed: "template_changed",
  release_changed: "release_changed",
};

function parsedDetail(details: string | null | undefined) {
  if (!details) return {};
  try {
    const value: unknown = JSON.parse(details);
    return value && typeof value === "object" ? value as Record<string, unknown> : {};
  } catch {
    return {};
  }
}

function textField(detail: Record<string, unknown>, key: string) {
  const value = detail[key];
  return typeof value === "string" && value ? value : undefined;
}

/** Maps a PostgREST/PostgreSQL error from move_publication_group to a UI-safe result. */
export function groupMoveError(error: { code?: string | null; message?: string | null; details?: string | null }): GroupMoveError {
  const message = error.message ?? "";
  const missingRpc = error.code === "PGRST202"
    || error.code === "PGRST203"
    || /could not find the function|schema cache/i.test(message);
  const mapped = missingRpc ? "rpc_unavailable"
    : databaseMessages[message]
      ?? Object.entries(databaseMessages).find(([key]) => message.includes(key))?.[1]
      ?? (error.code === "42501" ? "access" : "conflict");
  const detail = parsedDetail(error.details);
  return {
    code: mapped,
    message: groupMoveMessages[mapped],
    publicationId: textField(detail, "publicationId"),
    platformKey: textField(detail, "platformKey"),
    slotId: textField(detail, "slotId"),
    date: textField(detail, "date"),
  };
}

export type GroupPlanReason =
  | "missing"
  | "published"
  | "status"
  | "past"
  | "slot_incompatible"
  | "position_occupied";

export type GroupPlanItem = {
  id: string;
  release?: PublicationEntry;
  status: "compatible" | "already_positioned" | "incompatible" | "published" | "missing";
  reason?: GroupPlanReason;
};

export type GroupPlanOccupant = {
  platformKey: string;
  publicationId: string;
  status: "scheduled" | "published";
};

export type GroupPlan = {
  targets: { platformKey: string; method: PublicationMethod | null }[];
  items: GroupPlanItem[];
  compatible: PublicationEntry[];
  alreadyPositioned: PublicationEntry[];
  incompatible: { release: PublicationEntry; reason: GroupPlanReason }[];
  published: PublicationEntry[];
  missingIds: string[];
  duplicateIds: string[];
  duplicatePlatforms: string[];
  differentMaterials: boolean;
  occupied: GroupPlanOccupant[];
  missingPlatforms: string[];
  canApply: boolean;
};

export type GroupPlanInput = {
  /** Releases of the material, including published history. */
  releases: PublicationEntry[];
  selectedIds: string[];
  slot: ScheduleSlot;
  date: string;
  today: string;
  /** All entries of the target week; used only for occupancy. */
  entries: PublicationEntry[];
};

/**
 * Read-only preview for a future group assignment UI. The server operation
 * re-checks everything; this function never creates missing releases and never
 * mutates data.
 */
export function planPublicationGroup({ releases, selectedIds, slot, date, today, entries }: GroupPlanInput): GroupPlan {
  const duplicateIds = [...new Set(selectedIds.filter((id, index) => selectedIds.indexOf(id) !== index))];
  const uniqueIds = [...new Set(selectedIds)];
  const selected = uniqueIds.map((id) => ({ id, release: releases.find((entry) => entry.id === id) }));
  const selectedSet = new Set(uniqueIds);
  const targets = slotTargets(slot);
  const items: GroupPlanItem[] = [];
  const compatible: PublicationEntry[] = [];
  const alreadyPositioned: PublicationEntry[] = [];
  const incompatible: { release: PublicationEntry; reason: GroupPlanReason }[] = [];
  const published: PublicationEntry[] = [];
  const missingIds: string[] = [];

  for (const { id, release } of selected) {
    if (!release) {
      missingIds.push(id);
      items.push({ id, status: "missing", reason: "missing" });
      continue;
    }
    if (release.status === "published") {
      published.push(release);
      items.push({ id, release, status: "published", reason: "published" });
      continue;
    }
    if (release.status !== "reserve" && release.status !== "scheduled") {
      incompatible.push({ release, reason: "status" });
      items.push({ id, release, status: "incompatible", reason: "status" });
      continue;
    }
    if (!fitsSlot(slot, date, release.material.format, release.platform_key, release.publication_method ?? null)) {
      incompatible.push({ release, reason: "slot_incompatible" });
      items.push({ id, release, status: "incompatible", reason: "slot_incompatible" });
      continue;
    }
    if (isPastPublicationDate(date, today)) {
      incompatible.push({ release, reason: "past" });
      items.push({ id, release, status: "incompatible", reason: "past" });
      continue;
    }
    const available = canPlace(release, slot, date, today, entries);
    if (release.scheduled_on === date && release.schedule_slot === slot.id && available) {
      alreadyPositioned.push(release);
      items.push({ id, release, status: "already_positioned" });
      continue;
    }
    if (available) {
      compatible.push(release);
      items.push({ id, release, status: "compatible" });
      continue;
    }
    incompatible.push({ release, reason: "position_occupied" });
    items.push({ id, release, status: "incompatible", reason: "position_occupied" });
  }

  const existing = selected.flatMap(({ release }) => release ? [release] : []);
  const itemIds = new Set(existing.map((release) => release.item_id));
  const platformCounts = new Map<string, number>();
  for (const release of existing) {
    platformCounts.set(release.platform_key, (platformCounts.get(release.platform_key) ?? 0) + 1);
  }
  const duplicatePlatforms = [...platformCounts].filter(([, count]) => count > 1).map(([platform]) => platform);

  const occupied: GroupPlanOccupant[] = [];
  for (const target of targets) {
    const occupant = entries.find((entry) => !selectedSet.has(entry.id) && occupiesSlotStatus(entry.status)
      && entry.scheduled_on === date && entry.schedule_slot === slot.id && entry.platform_key === target.platformKey);
    if (occupant) {
      occupied.push({
        platformKey: target.platformKey,
        publicationId: occupant.id,
        status: occupant.status === "published" ? "published" : "scheduled",
      });
    }
  }

  const applicable = [...compatible, ...alreadyPositioned];
  const missingPlatforms = targets
    .filter((target) => !applicable.some((release) => release.platform_key === target.platformKey))
    .map((target) => target.platformKey);

  const canApply = items.length > 0
    && duplicateIds.length === 0
    && duplicatePlatforms.length === 0
    && itemIds.size <= 1
    && published.length === 0
    && incompatible.length === 0
    && missingIds.length === 0;

  return {
    targets,
    items,
    compatible,
    alreadyPositioned,
    incompatible,
    published,
    missingIds,
    duplicateIds,
    duplicatePlatforms,
    differentMaterials: itemIds.size > 1,
    occupied,
    missingPlatforms,
    canApply,
  };
}

/** Future UI can use the same platform + method labels as the graph. */
export function groupTargetLabel(platformKey: string, method: PublicationMethod | null, fallback: string) {
  return publicationLabel(platformKey, method, fallback);
}

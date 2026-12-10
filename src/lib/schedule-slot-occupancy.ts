import type { Publication } from "./publications.ts";

/**
 * A weekly-template slot position is identified by workspace, calendar date,
 * slot id and platform key. Scheduled and published releases occupy it; reserve
 * releases and releases without a slot do not.
 *
 * This is the same logical key as the partial unique index on publications.
 * The database index is the concurrency guard; this module centralises the
 * invariant for server checks and tests.
 */
export const occupiedPublicationStatuses = ["scheduled", "published"] as const;

export const occupiedSlotMessage = "На эту площадку в выбранном слоте уже назначен или опубликован выпуск.";

export type SlotOccupant = {
  id: string;
  workspace_id: string;
  platform_key: string;
  status: Publication["status"];
  scheduled_on: string | null;
  schedule_slot: string | null;
};

export type SlotPosition = {
  workspaceId: string;
  date: string;
  slotId: string;
  platformKey: string;
};

export function occupiesSlotStatus(status: Publication["status"]) {
  return status === "scheduled" || status === "published";
}

export function slotPositionOf(occupant: SlotOccupant): SlotPosition | null {
  if (!occupiesSlotStatus(occupant.status)) return null;
  if (!occupant.scheduled_on || !occupant.schedule_slot) return null;
  return {
    workspaceId: occupant.workspace_id,
    date: occupant.scheduled_on,
    slotId: occupant.schedule_slot,
    platformKey: occupant.platform_key,
  };
}

export function occupiesSlot(occupant: SlotOccupant) {
  return slotPositionOf(occupant) !== null;
}

export function sameSlotPosition(a: SlotPosition, b: SlotPosition) {
  return a.workspaceId === b.workspaceId
    && a.date === b.date
    && a.slotId === b.slotId
    && a.platformKey === b.platformKey;
}

/** Returns another release that already occupies the same position, if any. */
export function findSlotOccupant(
  occupants: readonly SlotOccupant[],
  position: SlotPosition,
  excludeId?: string,
): SlotOccupant | undefined {
  return occupants.find((occupant) => {
    if (occupant.id === excludeId) return false;
    const candidate = slotPositionOf(occupant);
    return candidate !== null && sameSlotPosition(candidate, position);
  });
}

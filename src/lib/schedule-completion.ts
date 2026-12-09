import { isPastPublicationDate, type PublicationEntry } from "./publications.ts";
import { fitsSlot, type ScheduleSlot } from "./schedule-template.ts";

export type ScheduleTarget = { slot: ScheduleSlot; date: string };

export type SlotCompletion = {
  totalPlatforms: number;
  assignedPlatforms: string[];
  freePlatforms: string[];
  complete: boolean;
  partial: boolean;
  entries: PublicationEntry[];
};

export type DayCompletion = {
  totalSlots: number;
  assignedSlots: number;
  partialSlots: number;
  progressSlots: number;
  freeSlots: number;
  needSlots: number;
  complete: boolean;
  noSlots: boolean;
  hasAnyAssigned: boolean;
};

export type WeekCompletion = {
  totalSlots: number;
  assignedSlots: number;
  partialSlots: number;
  needSlots: number;
  percent: number;
  hasSlots: boolean;
};

export type ScheduleFilter = "all" | "need" | "assigned";

export type DayStatus = "complete" | "partial" | "need" | "none" | "past";
export type DayTone = "accent" | "success" | "neutral";

export type DayVisualState = {
  status: DayStatus;
  tone: DayTone;
  label: string;
  warning: boolean;
};

/** Scheduled entries that actually fill this slot, including repeats of one platform. */
export function slotCompletion(slot: ScheduleSlot, date: string, entries: PublicationEntry[]): SlotCompletion {
  const placed = entries.filter((entry) => entry.status === "scheduled"
    && entry.scheduled_on === date
    && entry.schedule_slot === slot.id
    && fitsSlot(slot, date, entry.material.format, entry.platform_key));
  const assignedPlatforms = slot.platforms.filter((platform) => placed.some((entry) => entry.platform_key === platform));
  const freePlatforms = slot.platforms.filter((platform) => !assignedPlatforms.includes(platform));
  return {
    totalPlatforms: slot.platforms.length,
    assignedPlatforms,
    freePlatforms,
    complete: slot.platforms.length > 0 && freePlatforms.length === 0,
    partial: assignedPlatforms.length > 0 && freePlatforms.length > 0,
    entries: placed,
  };
}

export function dayCompletion(targets: ScheduleTarget[], entries: PublicationEntry[]): DayCompletion {
  const slots = targets.map(({ slot, date }) => slotCompletion(slot, date, entries));
  const totalSlots = slots.length;
  const assignedSlots = slots.filter((slot) => slot.complete).length;
  const partialSlots = slots.filter((slot) => slot.partial).length;
  const freeSlots = slots.filter((slot) => slot.assignedPlatforms.length === 0).length;
  return {
    totalSlots,
    assignedSlots,
    partialSlots,
    progressSlots: assignedSlots + partialSlots,
    freeSlots,
    needSlots: totalSlots - assignedSlots,
    complete: totalSlots > 0 && assignedSlots === totalSlots,
    noSlots: totalSlots === 0,
    hasAnyAssigned: slots.some((slot) => slot.assignedPlatforms.length > 0),
  };
}

export function weekCompletion(targets: ScheduleTarget[], entries: PublicationEntry[]): WeekCompletion {
  const slots = targets.map(({ slot, date }) => slotCompletion(slot, date, entries));
  const totalSlots = slots.length;
  const assignedSlots = slots.filter((slot) => slot.complete).length;
  const partialSlots = slots.filter((slot) => slot.partial).length;
  return {
    totalSlots,
    assignedSlots,
    partialSlots,
    needSlots: totalSlots - assignedSlots,
    percent: totalSlots > 0 ? Math.round((assignedSlots / totalSlots) * 100) : 0,
    hasSlots: totalSlots > 0,
  };
}

export function matchesFilter(target: ScheduleTarget, entries: PublicationEntry[], filter: ScheduleFilter, today: string) {
  if (filter === "all") return true;
  const { complete } = slotCompletion(target.slot, target.date, entries);
  if (filter === "assigned") return complete;
  return !complete && !isPastPublicationDate(target.date, today);
}

export function filterTargets(
  targets: ScheduleTarget[],
  entries: PublicationEntry[],
  filter: ScheduleFilter,
  today: string,
): ScheduleTarget[] {
  return filter === "all" ? targets : targets.filter((target) => matchesFilter(target, entries, filter, today));
}

export function filterCounts(
  targets: ScheduleTarget[],
  entries: PublicationEntry[],
  today: string,
): Record<ScheduleFilter, number> {
  return {
    all: targets.length,
    need: targets.filter((target) => matchesFilter(target, entries, "need", today)).length,
    assigned: targets.filter((target) => matchesFilter(target, entries, "assigned", today)).length,
  };
}

export function dayVisualState(completion: DayCompletion, isToday: boolean, isPast: boolean): DayVisualState {
  if (completion.noSlots) {
    return { status: "none", tone: isToday ? "accent" : "neutral", label: "Без публикаций", warning: false };
  }
  if (completion.complete) {
    return {
      status: "complete",
      tone: isToday ? "accent" : "success",
      label: "Заполнен",
      warning: false,
    };
  }
  if (isPast) {
    return {
      status: "past",
      tone: "neutral",
      label: `${completion.progressSlots} из ${completion.totalSlots} назначено`,
      warning: false,
    };
  }
  if (completion.hasAnyAssigned) {
    return {
      status: "partial",
      tone: isToday ? "accent" : "neutral",
      label: `${completion.progressSlots} из ${completion.totalSlots} назначено`,
      warning: true,
    };
  }
  return {
    status: "need",
    tone: isToday ? "accent" : "neutral",
    label: `Нужно назначить ${completion.needSlots}`,
    warning: false,
  };
}

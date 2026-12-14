import type { Publication } from "../../lib/publications.ts";
import type { Readiness } from "../../lib/studio.ts";

export type ReadinessStatus = Readiness;
export type PublicationStatus = Publication["status"];
export type StatusTone = "neutral" | "success" | "info";

export type StatusMeta = {
  label: string;
  tone: StatusTone;
};

export const readinessStatusMeta = {
  draft: { label: "Черновик", tone: "neutral" },
  ready: { label: "Готово", tone: "success" },
} as const satisfies Record<ReadinessStatus, StatusMeta>;

export const publicationStatusMeta = {
  reserve: { label: "В резерве", tone: "neutral" },
  scheduled: { label: "В графике", tone: "info" },
  published: { label: "Опубликовано", tone: "success" },
} as const satisfies Record<PublicationStatus, StatusMeta>;

export const statusToneClass: Record<StatusTone, string> = {
  neutral: "bg-neutral-surface text-neutral-foreground",
  success: "bg-success-surface text-success-foreground",
  info: "bg-info-surface text-info-foreground",
};

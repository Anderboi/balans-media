import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";
import {
  publicationStatusMeta, readinessStatusMeta, statusToneClass,
  type PublicationStatus, type ReadinessStatus,
} from "./status";

type StatusLabelProps = Omit<ComponentProps<"span">, "children"> & (
  | { group: "readiness"; status: ReadinessStatus }
  | { group: "publication"; status: PublicationStatus }
);

export function StatusLabel(props: StatusLabelProps) {
  const { group, status, className, ...rest } = props;
  const meta = group === "readiness"
    ? readinessStatusMeta[status as ReadinessStatus]
    : publicationStatusMeta[status as PublicationStatus];
  return (
    <span
      className={cn(
        "inline-flex min-h-6 items-center rounded-control px-2 py-0.5 text-xs font-medium",
        statusToneClass[meta.tone],
        className,
      )}
      {...rest}
    >
      {meta.label}
    </span>
  );
}

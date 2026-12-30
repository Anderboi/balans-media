import { Check } from "lucide-react";
import type { PublicationEntry } from "@/lib/publications";
import { cn } from "@/lib/utils";

export function scheduleReleaseStatusLabel(status: PublicationEntry["status"], deferred = false) {
  return status === "published" ? "Опубликовано" : status === "scheduled" ? deferred ? "Отложено" : "Назначено" : "В резерве";
}

/** Schedule wording: a scheduled release is «Назначено», not the generic «В графике». */
export function ScheduleReleaseStatus({ status, className, deferred }: {
  status: PublicationEntry["status"];
  className?: string;
  deferred?: boolean;
}) {
  return <span className={cn("inline-flex min-h-5 shrink-0 items-center gap-1 text-[11px] font-medium",
    status === "published" ? "text-success" : "text-muted-foreground", className)}>
    {status !== "reserve" && <Check size={12} aria-hidden="true" />}
    {scheduleReleaseStatusLabel(status, deferred)}
  </span>;
}

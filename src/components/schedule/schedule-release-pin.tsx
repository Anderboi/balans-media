import { Pin } from "lucide-react";

export function ScheduleReleasePin() {
  return <span role="img" aria-label="Закреплено" title="Закреплено" className="inline-flex shrink-0 text-accent-foreground">
    <Pin size={14} aria-hidden="true" />
  </span>;
}

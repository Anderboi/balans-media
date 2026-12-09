import type { LucideIcon } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/utils";

type EmptyStateProps = Omit<ComponentProps<"div">, "title" | "children"> & {
  title: ReactNode;
  description?: ReactNode;
  icon?: LucideIcon;
  action?: ReactNode;
  compact?: boolean;
  dashed?: boolean;
};

export function EmptyState({
  title, description, icon: Icon, action, compact = false, dashed = false, className, ...props
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center gap-3 rounded-card border border-border bg-card px-4 text-center",
        compact ? "py-6" : "py-10",
        dashed && "border-dashed",
        className,
      )}
      {...props}
    >
      {Icon && (
        <span className={cn("grid shrink-0 place-items-center rounded-full bg-muted text-muted-foreground", compact ? "size-8" : "size-10")}>
          <Icon size={compact ? 16 : 20} aria-hidden="true" />
        </span>
      )}
      <div className="max-w-prose space-y-1">
        <p className={cn("font-medium text-foreground", compact ? "text-sm" : "text-base")}>{title}</p>
        {description && <p className="break-words text-sm text-muted-foreground">{description}</p>}
      </div>
      {action && <div className="flex flex-wrap items-center justify-center gap-2">{action}</div>}
    </div>
  );
}

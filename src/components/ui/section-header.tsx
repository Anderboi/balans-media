import type { LucideIcon } from "lucide-react";
import type { ComponentProps, ReactNode, Ref } from "react";
import { cn } from "@/lib/utils";

type SectionHeaderProps = Omit<ComponentProps<"div">, "title" | "id"> & {
  title: ReactNode;
  description?: ReactNode;
  icon?: LucideIcon;
  count?: number | string;
  actions?: ReactNode;
  as?: "h2" | "h3" | "h4";
  id?: string;
  headingRef?: Ref<HTMLHeadingElement>;
  headingTabIndex?: number;
};

export function SectionHeader({
  title, description, icon: Icon, count, actions, as: Heading = "h2", id,
  headingRef, headingTabIndex, className, ...props
}: SectionHeaderProps) {
  return (
    <div className={cn("flex flex-wrap items-start justify-between gap-x-4 gap-y-2", className)} {...props}>
      <div className="flex min-w-0 items-start gap-3">
        {Icon && <Icon size={20} className="mt-0.5 shrink-0 text-muted-foreground" aria-hidden="true" />}
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Heading ref={headingRef} tabIndex={headingTabIndex} id={id}
              className="min-w-0 break-words text-lg font-medium leading-snug text-foreground">
              {title}
            </Heading>
            {count !== undefined && (
              <span className="rounded-full bg-muted px-2 py-0.5 font-mono text-xs text-foreground">{count}</span>
            )}
          </div>
          {description && <p className="mt-1 break-words text-sm text-muted-foreground">{description}</p>}
        </div>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

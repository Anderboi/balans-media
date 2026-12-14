import type { LucideIcon } from "lucide-react";
import type { ComponentProps } from "react";
import { Button, buttonIconSize } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export type IconButtonVariant = NonNullable<ComponentProps<typeof Button>["variant"]>;

type IconButtonProps = Omit<ComponentProps<typeof Button>, "children" | "variant" | "aria-label"> & {
  label: string;
  icon: LucideIcon;
  variant?: IconButtonVariant;
};

const square = { xs: "size-7", sm: "size-8", md: "size-10", lg: "size-12", xl: "size-14" };
const destructiveClass = "text-destructive hover:bg-error-surface active:bg-destructive active:text-destructive-foreground";

export function IconButton({
  label, icon: Icon, variant = "default", size, busy, className, title, ...props
}: IconButtonProps) {
  const dimension = size ?? "md";
  return (
    <Button
      {...props}
      variant={variant === "destructive" ? "ghost" : variant}
      size={dimension}
      busy={busy}
      aria-label={label}
      title={title ?? label}
      className={cn("shrink-0 px-0", square[dimension], variant === "destructive" && destructiveClass, className)}
    >
      {!busy && <Icon size={buttonIconSize[dimension]} strokeWidth={1.75} aria-hidden="true" />}
    </Button>
  );
}

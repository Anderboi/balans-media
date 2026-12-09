import type { LucideIcon } from "lucide-react";
import type { ComponentProps } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export type IconButtonVariant = "default" | "ghost" | "outline" | "destructive";

type IconButtonProps = Omit<ComponentProps<typeof Button>, "children" | "variant" | "aria-label"> & {
  label: string;
  icon: LucideIcon;
  variant?: IconButtonVariant;
};

const destructiveClass = "border-transparent text-destructive hover:bg-destructive/10";

export function IconButton({ label, icon: Icon, variant = "default", className, title, ...props }: IconButtonProps) {
  return (
    <Button
      {...props}
      variant={variant === "destructive" ? "ghost" : variant}
      aria-label={label}
      title={title ?? label}
      className={cn("size-11 shrink-0 px-0 md:size-10", variant === "destructive" && destructiveClass, className)}
    >
      <Icon size={18} aria-hidden="true" />
    </Button>
  );
}

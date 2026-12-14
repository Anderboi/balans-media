import { cva, type VariantProps } from "class-variance-authority";
import { LoaderCircle } from "lucide-react";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export const buttonVariants = cva(
  "inline-flex cursor-pointer items-center justify-center gap-2 rounded-control border font-medium transition-colors duration-(--motion-fast) ease-(--ease-standard) disabled:pointer-events-none disabled:border-transparent disabled:bg-disabled disabled:text-neutral-foreground",
  {
    variants: {
      variant: {
        default: "border-primary bg-primary text-primary-foreground hover:bg-primary-hover active:bg-primary-pressed",
        secondary: "border-transparent bg-secondary text-secondary-foreground hover:bg-border active:bg-input/40",
        outline: "border-input bg-card text-foreground hover:border-neutral-foreground hover:bg-muted active:border-foreground active:bg-border",
        ghost: "border-transparent text-foreground hover:bg-muted active:bg-border",
        destructive: "border-destructive bg-destructive text-destructive-foreground hover:bg-destructive/90 active:bg-destructive active:shadow-inner",
      },
      size: {
        xs: "min-h-7 px-2 text-xs leading-[1.4]",
        sm: "min-h-8 px-3 text-[13px] leading-[1.4]",
        md: "min-h-10 px-4 text-sm leading-[1.4]",
        lg: "min-h-12 px-5 text-base leading-[1.4]",
        xl: "min-h-14 px-6 text-base leading-[1.4]",
      },
    },
    compoundVariants: [{
      size: ["xs", "sm", "md"],
      className: "max-md:min-h-11 max-md:min-w-11 pointer-coarse:min-h-11 pointer-coarse:min-w-11",
    }],
    defaultVariants: { variant: "default", size: "md" },
  },
);

export const buttonIconSize = { xs: 16, sm: 16, md: 20, lg: 24, xl: 24 } as const;

type ButtonProps = ComponentProps<"button"> & VariantProps<typeof buttonVariants> & {
  busy?: boolean;
};

export function Button({
  className, variant, size, type = "button", disabled, busy, children, ...props
}: ButtonProps) {
  return (
    <button
      data-slot="button"
      {...props}
      type={type}
      disabled={disabled || busy}
      aria-busy={busy || props["aria-busy"]}
      className={cn(buttonVariants({ variant, size }), className)}
    >
      {busy && <LoaderCircle aria-hidden="true" size={buttonIconSize[size ?? "md"]} strokeWidth={1.75}
        className="motion-safe:animate-spin" />}
      {children}
    </button>
  );
}

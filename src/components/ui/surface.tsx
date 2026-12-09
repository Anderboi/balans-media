import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export const surfaceVariants = cva("border border-border", {
  variants: {
    variant: {
      card: "rounded-card bg-card",
      panel: "rounded-panel bg-card",
      subtle: "rounded-card bg-muted",
    },
  },
  defaultVariants: { variant: "card" },
});

export function Surface({ variant, className, ...props }: ComponentProps<"div"> & VariantProps<typeof surfaceVariants>) {
  return <div className={cn(surfaceVariants({ variant }), className)} {...props} />;
}

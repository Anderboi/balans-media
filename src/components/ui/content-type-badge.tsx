import { AtSign, CircleDashed, FileText, Layers, Send, Video, type LucideIcon } from "lucide-react";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";
import { contentCategoryFor, neutralContentCategoryMeta, type ContentCategory } from "./content-type";

const categoryIcons: Record<ContentCategory, LucideIcon> = {
  video: Video,
  stories: CircleDashed,
  article: FileText,
  telegram: Send,
  threads: AtSign,
  carousel: Layers,
};

type ContentTypeBadgeProps = Omit<ComponentProps<"span">, "children"> & {
  category: string;
  label?: string;
  showIcon?: boolean;
};

export function ContentTypeBadge({ category, label, showIcon = true, className, ...props }: ContentTypeBadgeProps) {
  const meta = contentCategoryFor(category);
  const Icon = meta ? categoryIcons[category as ContentCategory] : null;
  return (
    <span
      className={cn(
        "inline-flex min-h-6 max-w-full items-center gap-1.5 rounded-control px-2 py-0.5 text-xs font-medium",
        meta ? meta.className : neutralContentCategoryMeta.className,
        className,
      )}
      {...props}
    >
      {showIcon && Icon && <Icon size={14} className="shrink-0" aria-hidden="true" />}
      <span className="min-w-0 break-words">{label ?? meta?.label ?? neutralContentCategoryMeta.label}</span>
    </span>
  );
}

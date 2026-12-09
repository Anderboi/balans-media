import { Shapes } from "lucide-react";
import { contentCategoryMeta, neutralContentCategoryMeta, type ContentCategory } from "@/components/ui/content-type";
import { contentTypeIcons } from "@/components/ui/content-type-icons";
import { cn } from "@/lib/utils";

export function ScheduleCategoryIcon({ category, className }: {
  category: ContentCategory | null;
  className?: string;
}) {
  const Icon = category ? contentTypeIcons[category] : Shapes;
  const meta = category ? contentCategoryMeta[category] : neutralContentCategoryMeta;
  return <span className={cn("grid size-10 shrink-0 place-items-center rounded-card", meta.className, className)} aria-hidden="true">
    <Icon size={18} />
  </span>;
}

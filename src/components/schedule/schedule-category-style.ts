import type { ContentCategory } from "@/components/ui/content-type";

export type CategorySurface = {
  border: string;
  background: string;
};

/** Visual treatment for an assigned publication, never a readiness signal. */
export const categorySurface: Record<ContentCategory, CategorySurface> = {
  video: { border: "border-content-video-foreground/40", background: "bg-content-video/60" },
  stories: { border: "border-content-stories-foreground/40", background: "bg-content-stories/60" },
  article: { border: "border-content-article-foreground/40", background: "bg-content-article/60" },
  telegram: { border: "border-content-telegram-foreground/40", background: "bg-content-telegram/60" },
  threads: { border: "border-content-threads-foreground/40", background: "bg-content-threads/60" },
  carousel: { border: "border-content-carousel-foreground/40", background: "bg-content-carousel/60" },
};

export const neutralCategorySurface: CategorySurface = {
  border: "border-border",
  background: "bg-muted/40",
};

export function scheduleCategorySurface(category: ContentCategory | null): CategorySurface {
  return category ? categorySurface[category] : neutralCategorySurface;
}

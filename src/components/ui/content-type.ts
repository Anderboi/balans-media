export const contentCategories = [
  "video",
  "stories",
  "article",
  "telegram",
  "threads",
  "carousel",
] as const;

export type ContentCategory = (typeof contentCategories)[number];

export type ContentCategoryMeta = {
  label: string;
  className: string;
};

export const contentCategoryMeta = {
  video: { label: "Видео", className: "bg-content-video text-content-video-foreground" },
  stories: { label: "Stories", className: "bg-content-stories text-content-stories-foreground" },
  article: { label: "Статья", className: "bg-content-article text-content-article-foreground" },
  telegram: { label: "Telegram", className: "bg-content-telegram text-content-telegram-foreground" },
  threads: { label: "Threads", className: "bg-content-threads text-content-threads-foreground" },
  carousel: { label: "Карусель", className: "bg-content-carousel text-content-carousel-foreground" },
} as const satisfies Record<ContentCategory, ContentCategoryMeta>;

export const neutralContentCategoryMeta: ContentCategoryMeta = {
  label: "Контент",
  className: "bg-muted text-foreground",
};

export function contentCategoryFor(category: string): ContentCategoryMeta | undefined {
  return Object.hasOwn(contentCategoryMeta, category)
    ? contentCategoryMeta[category as ContentCategory]
    : undefined;
}

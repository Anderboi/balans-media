import type { Format } from "./studio.ts";

/**
 * Publication method is the way a material is published on a platform.
 * It is independent from the source material format (article, post, carousel,
 * video) and from the platform key.
 *
 * The catalogue is the single source for allowed platform + method pairs,
 * display labels, compatible source formats and visual categories. Zod schemas,
 * server actions and React components read it instead of keeping their own
 * copies.
 */
export const publicationMethodKeys = [
  "reels",
  "stories",
  "carousel",
  "post",
  "clips",
  "video",
  "article",
  "short",
] as const;

export type PublicationMethod = (typeof publicationMethodKeys)[number];

export type PublicationCategory = "video" | "stories" | "article" | "carousel" | "telegram" | "threads";

export type PublicationMethodDefinition = {
  platformKey: string;
  method: PublicationMethod;
  label: string;
  formats: readonly Format[];
  category: PublicationCategory | null;
};

/**
 * Stories accept video and image material. The existing model represents one
 * image as a one-slide carousel, so `carousel` is the image-capable format.
 * A dedicated image material format is a separate task; no fake `image` format
 * is introduced here.
 */
export const publicationMethodDefinitions: readonly PublicationMethodDefinition[] = [
  { platformKey: "instagram", method: "reels", label: "Instagram Reels", formats: ["video"], category: "video" },
  { platformKey: "instagram", method: "stories", label: "Instagram Stories", formats: ["video", "carousel"], category: "stories" },
  { platformKey: "instagram", method: "carousel", label: "Instagram · Карусель", formats: ["carousel"], category: "carousel" },
  { platformKey: "instagram", method: "post", label: "Instagram · Пост", formats: ["carousel", "video"], category: null },
  { platformKey: "vk", method: "clips", label: "VK Клипы", formats: ["video"], category: "video" },
  { platformKey: "vk", method: "carousel", label: "VK · Карусель", formats: ["carousel"], category: "carousel" },
  { platformKey: "vk", method: "post", label: "VK · Пост", formats: ["post"], category: null },
  { platformKey: "tiktok", method: "video", label: "TikTok Video", formats: ["video"], category: "video" },
  { platformKey: "telegram", method: "post", label: "Telegram · Пост", formats: ["post"], category: "telegram" },
  { platformKey: "threads", method: "post", label: "Threads · Пост", formats: ["post"], category: "threads" },
  { platformKey: "dzen", method: "article", label: "Дзен · Статья", formats: ["article"], category: "article" },
  { platformKey: "youtube_shorts", method: "short", label: "YouTube Shorts", formats: ["video"], category: "video" },
];

export function publicationMethodDefinition(
  platformKey: string,
  method: PublicationMethod,
): PublicationMethodDefinition | undefined {
  return publicationMethodDefinitions.find((entry) => entry.platformKey === platformKey && entry.method === method);
}

export function publicationMethodsForPlatform(platformKey: string): readonly PublicationMethodDefinition[] {
  return publicationMethodDefinitions.filter((entry) => entry.platformKey === platformKey);
}

export function publicationMethodsForFormat(platformKey: string, format: Format): readonly PublicationMethodDefinition[] {
  return publicationMethodsForPlatform(platformKey).filter((entry) => entry.formats.includes(format));
}

export function isPublicationMethodCompatible(platformKey: string, method: PublicationMethod, format: Format) {
  return Boolean(publicationMethodDefinition(platformKey, method)?.formats.includes(format));
}

export function publicationMethodCategory(platformKey: string, method: PublicationMethod): PublicationCategory | null {
  return publicationMethodDefinition(platformKey, method)?.category ?? null;
}

/** Human label for a release: method when known, platform label for legacy rows. */
export function publicationLabel(platformKey: string, method: PublicationMethod | null | undefined, fallback: string) {
  return method ? publicationMethodDefinition(platformKey, method)?.label ?? fallback : fallback;
}

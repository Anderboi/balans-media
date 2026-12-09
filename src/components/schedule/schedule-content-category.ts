import type { Format } from "../../lib/studio.ts";
import type { ContentCategory } from "../ui/content-type.ts";

/**
 * Visual category for a schedule slot or a publication inside it.
 *
 * Stories are deliberately not inferred: the schedule model has no reliable
 * marker that distinguishes Instagram Stories from a regular Instagram post,
 * and guessing from a free-form title is forbidden. Such slots stay neutral.
 */
export function scheduleContentCategory(
  format: Format,
  platforms: readonly string[],
): ContentCategory | null {
  switch (format) {
    case "video": return "video";
    case "article": return "article";
    case "carousel": return "carousel";
    case "post":
      if (platforms.length !== 1) return null;
      if (platforms[0] === "telegram") return "telegram";
      if (platforms[0] === "threads") return "threads";
      return null;
  }
}

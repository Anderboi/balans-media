import { motionDesign } from "./motion-design.ts";
import type { InteriorCover } from "./model.ts";

const { layout, gradient, minimal } = motionDesign.interiorCover;

/** Formats a numeric area without adding a unit twice or trailing zeros. */
export function formatAreaM2(value: number): string {
  const formatted = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 }).format(value);
  return `${formatted} м²`;
}

/**
 * New fields win over legacy string fields. If a project predates Task 2B.02b
 * and has no new fields, the legacy order (area, location) is preserved.
 * No value is parsed out of arbitrary legacy text.
 */
export function coverMetadataLines(cover: InteriorCover): string[] {
  const objectType = cover.objectType.trim();
  const city = cover.city.trim();
  const projectName = cover.projectName.trim();
  const hasNewMetadata = Boolean(objectType || city || cover.areaM2 !== null || projectName);

  if (!hasNewMetadata) {
    const legacyLine = [cover.eyebrow.trim(), cover.area.trim(), cover.location.trim()].filter(Boolean).join(" · ");
    return [legacyLine, cover.project.trim()].filter(Boolean);
  }

  const resolvedType = objectType ? objectType.toLocaleUpperCase("ru-RU") : cover.eyebrow.trim();
  const resolvedCity = city || cover.location.trim();
  const resolvedArea = cover.areaM2 !== null ? formatAreaM2(cover.areaM2) : cover.area.trim();
  const place = [resolvedCity, resolvedArea].filter(Boolean).join(" · ");
  return [resolvedType, place, projectName || cover.project.trim()].filter(Boolean);
}

/** Version 1 projects keep the two-line metadata block they were saved with. */
export function coverUsesLegacyLayout(cover: InteriorCover): boolean {
  return cover.metadataVersion === 1 && !cover.objectType.trim() && !cover.city.trim()
    && cover.areaM2 === null && !cover.projectName.trim();
}

/** Minimal omits a project line that would repeat the title. */
export function coverMinimalMetadataLines(cover: InteriorCover): string[] {
  let lines = coverMetadataLines(cover);
  const title = cover.title.trim().toLocaleLowerCase("ru-RU");
  const project = (cover.projectName.trim() || cover.project.trim()).toLocaleLowerCase("ru-RU");
  if (title && project && project === title && lines.length >= 2) lines = lines.slice(0, -1);

  // The 40 px mono line has a narrow measure. Split a long city/area pair
  // instead of letting the separator dangle at the end of a wrapped line.
  const hasType = Boolean(cover.objectType.trim() || cover.eyebrow.trim());
  const placeIndex = hasType ? 1 : 0;
  const place = lines[placeIndex];
  if (cover.style === "minimal" && place?.includes(" · ") && place.length > 32) {
    const split = place.lastIndexOf(" · ");
    lines = [...lines.slice(0, placeIndex), place.slice(0, split), place.slice(split + 3), ...lines.slice(placeIndex + 1)];
  }
  return lines;
}

/** Reading time for the new Minimal cover; Editorial keeps its legacy timing. */
export type CoverMetadataParts = {
  objectType: string; place: string; project: string; showObjectType: boolean;
};

/** Structured metadata keeps the type hierarchy while respecting the toggle. */
export function coverMetadataParts(cover: InteriorCover): CoverMetadataParts {
  const objectType = cover.objectType.trim();
  const city = cover.city.trim();
  const projectName = cover.projectName.trim();
  const hasNewMetadata = Boolean(objectType || city || cover.areaM2 !== null || projectName);
  const legacyType = cover.eyebrow.trim();
  const legacyPlace = [cover.area.trim(), cover.location.trim()].filter(Boolean).join(" · ");
  const legacyProject = cover.project.trim();
  const type = hasNewMetadata ? (objectType ? objectType.toLocaleUpperCase("ru-RU") : legacyType) : legacyType;
  const rawPlace = hasNewMetadata
    ? [city || cover.location.trim(), cover.areaM2 !== null ? formatAreaM2(cover.areaM2) : cover.area.trim()].filter(Boolean).join(" · ")
    : legacyPlace;
  const project = hasNewMetadata ? projectName || legacyProject : legacyProject;
  const title = cover.title.trim().toLocaleLowerCase("ru-RU");
  const dedupedProject = project && project.toLocaleLowerCase("ru-RU") === title ? "" : project;
  const place = rawPlace.includes(" · ") && rawPlace.length > 32
    ? rawPlace.slice(0, rawPlace.lastIndexOf(" · ")) + "\n" + rawPlace.slice(rawPlace.lastIndexOf(" · ") + 3)
    : rawPlace;
  return {
    objectType: type,
    place,
    project: dedupedProject,
    showObjectType: Boolean(cover.showObjectType && type),
  };
}

export function coverReadingMinimumMs(cover: InteriorCover): number {
  if (cover.style === "pure") return 1500;
  const base = cover.style === "editorial" ? 2000 : 1500;
  const parts = coverMetadataParts(cover);
  const visible = [parts.showObjectType ? parts.objectType : "", parts.place, parts.project].filter(Boolean).join(" ");
  const characters = cover.title.trim().length + visible.length;
  const lineCount = (text: string) => text ? text.split("\n").reduce((sum, line) => sum + Math.max(1, Math.ceil(line.length / 34)), 0) : 0;
  const estimatedLines = lineCount(parts.showObjectType ? parts.objectType : "") + lineCount(parts.place) + lineCount(parts.project);
  return Math.min(6000, Math.max(base, base + Math.max(0, characters - 24) * 35 + Math.max(0, estimatedLines - 2) * 180));
}

export function coverTextLayout(mode: "editorial" | "minimal", heights: {
  objectType: number; place: number; project: number; title: number;
}, hasTitle: boolean, divider: boolean) {
  const minimalMode = mode === "minimal";
  const top = minimalMode ? minimal.top : layout.top;
  const gapAfterType = 8;
  const gapAfterPlace = 6;
  const dividerGap = minimalMode ? minimal.dividerGap : layout.dividerGap;
  const titleGap = minimalMode ? minimal.titleGap : layout.titleGap;
  let cursor = top;
  const hasPlaceOrProject = Boolean(heights.place || heights.project);
  const objectTypeTop = heights.objectType ? cursor : null;
  if (heights.objectType) cursor += heights.objectType + (hasPlaceOrProject ? gapAfterType : 0);
  const placeTop = heights.place ? cursor : null;
  if (heights.place) {
    cursor += heights.place;
    if (heights.project) cursor += gapAfterPlace;
  }
  const projectTop = heights.project ? cursor : null;
  if (heights.project) cursor += heights.project;
  const metaBottom = cursor;
  const dividerY = hasTitle && divider && metaBottom > top ? metaBottom + dividerGap : null;
  const titleTop = !hasTitle ? null : metaBottom === top ? top : (dividerY ?? metaBottom) + (dividerY ? titleGap : 18);
  const textBottom = titleTop !== null && hasTitle ? titleTop + heights.title : metaBottom;
  const maxBottom = minimalMode ? minimal.bottom : 1100;
  return {
    objectTypeTop, placeTop, projectTop, metaBottom, dividerY, titleTop, textBottom,
    fits: textBottom <= maxBottom, maxBottom,
  };
}

export function minimalCoverTextPositions(metaHeight: number, titleHeight: number,
  hasMeta: boolean, hasTitle: boolean, divider: boolean) {
  const metaTop = minimal.top;
  const metaBottom = hasMeta ? metaTop + metaHeight : metaTop;
  const dividerY = hasMeta && hasTitle && divider ? metaBottom + minimal.dividerGap : null;
  const titleTop = !hasTitle ? null : hasMeta ? (dividerY ?? metaBottom) + (dividerY ? minimal.titleGap : minimal.gap) : metaTop;
  const textBottom = hasTitle && titleTop !== null ? titleTop + titleHeight : metaBottom;
  return { metaTop, metaBottom, dividerY, titleTop, textBottom, fits: textBottom <= minimal.bottom };
}

export function minimalCoverShadowGradient(color: string, intensity: number, scale = 1): { background: string; maskImage: string } | null {
  const opacity = Math.min(1, Math.max(0, intensity / 100));
  if (opacity <= 0) return null;
  const { r, g, b } = hexToRgb(color);
  const alpha = (value: number) => Number((value * opacity * scale).toFixed(4));
  return {
    background: `radial-gradient(ellipse closest-side at 50% 40%, rgba(${r},${g},${b},${alpha(minimal.shadow.alphas[0])}) 0%, `
      + `rgba(${r},${g},${b},${alpha(minimal.shadow.alphas[1])}) 65%, rgba(${r},${g},${b},0) 100%)`,
    maskImage: "none",
  };
}

export function coverHasText(cover: InteriorCover): boolean {
  return Boolean(cover.title.trim() || coverMetadataLines(cover).length);
}

/** The gradient scales only its alpha; geometry and photo stay untouched. */
export function coverVeilGradient(color: string, intensity: number): string | null {
  const opacity = Math.min(1, Math.max(0, intensity / 100));
  if (opacity <= 0) return null;
  const { r, g, b } = hexToRgb(color);
  const alpha = (value: number) => Number((value * opacity).toFixed(4));
  return `linear-gradient(180deg, rgba(${r},${g},${b},${alpha(gradient.alphas[0])}) 0px, `
    + `rgba(${r},${g},${b},${alpha(gradient.alphas[1])}) ${gradient.middle}px, `
    + `rgba(${r},${g},${b},${alpha(gradient.alphas[2])}) ${gradient.soft}px, `
    + `rgba(${r},${g},${b},0) ${gradient.end}px)`;
}

export function legacyCoverTextPositions(metaCount: number, hasTitle: boolean, divider: boolean) {
  return {
    metaTop: layout.top,
    metaStep: layout.metaStep,
    metaBottom: metaCount ? layout.top + metaCount * layout.metaStep - 4 : layout.top,
    dividerY: hasTitle && divider && metaCount ? 352 : null,
    titleTop: hasTitle ? 372 : null,
  };
}

export function coverTextPositions(metaCount: number, hasTitle: boolean, divider: boolean) {
  const metaBottom = metaCount ? layout.top + metaCount * layout.metaStep - 4 : layout.top;
  const dividerY = metaCount && hasTitle && divider ? metaBottom + layout.dividerGap : null;
  const titleTop = !hasTitle ? null : metaCount === 0 ? layout.top : (dividerY ?? metaBottom) + (dividerY ? layout.titleGap : 18);
  return {
    metaTop: layout.top,
    metaStep: layout.metaStep,
    metaBottom,
    dividerY,
    titleTop,
  };
}

function hexToRgb(hex: string) {
  const value = hex.replace("#", "");
  const normalized = value.length === 3 ? value.split("").map((part) => part + part).join("") : value;
  return {
    r: Number.parseInt(normalized.slice(0, 2), 16),
    g: Number.parseInt(normalized.slice(2, 4), 16),
    b: Number.parseInt(normalized.slice(4, 6), 16),
  };
}

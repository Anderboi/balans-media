import { motionDesign } from "./motion-design.ts";
import type { InteriorCover } from "./model.ts";

const { layout, gradient } = motionDesign.interiorCover;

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

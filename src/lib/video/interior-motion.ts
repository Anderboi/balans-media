import type { InteriorMotion, InteriorMotionIntensity } from "./model.ts";

export const interiorMotionRanges = {
  zoomIn: { soft: 3, medium: 8, strong: 15 },
  zoomOut: { soft: 4, medium: 8, strong: 15 },
  pan: { soft: 7, medium: 12, strong: 18 },
} as const;

export type InteriorMotionState = {
  scale: number;
  x: number;
  y: number;
  origin?: string;
};

/**
 * Gentle operator-like motion: mostly smooth, but never completely stops at
 * the edges. Legacy projects keep the old cubic zoom / linear pan exactly.
 */
export function operatorEase(progress: number) {
  const t = Math.min(1, Math.max(0, progress));
  return 0.35 * t + 0.65 * (0.5 - 0.5 * Math.cos(Math.PI * t));
}

export function interiorMotionAt(motion: InteriorMotion, intensity: InteriorMotionIntensity | undefined,
  progress: number, fit: "cover" | "contain" = "cover"): InteriorMotionState {
  const t = Math.min(1, Math.max(0, progress));

  // No intensity means a project saved before Task 2B.02f. Keep the exact
  // previous easing, scale and translation.
  if (!intensity) {
    const eased = 1 - (1 - t) ** 3;
    switch (motion) {
      case "zoom-in": return { scale: 1 + 0.03 * eased, x: 0, y: 0 };
      case "zoom-out": return { scale: 1.04 - 0.04 * eased, x: 0, y: 0 };
      case "pan-x": return { scale: 1.12, x: 3.5 * (2 * t - 1), y: 0 };
      case "pan-y": return { scale: 1.12, x: 0, y: 3.5 * (2 * t - 1) };
      default: return { scale: 1, x: 0, y: 0 };
    }
  }

  if (motion === "still") return { scale: 1, x: 0, y: 0 };
  const eased = operatorEase(t);

  if (motion === "zoom-in") {
    const range = interiorMotionRanges.zoomIn[intensity] / 100;
    return { scale: 1 + range * eased, x: 0, y: 0 };
  }
  if (motion === "zoom-out") {
    const range = interiorMotionRanges.zoomOut[intensity] / 100;
    return { scale: 1 + range * (1 - eased), x: 0, y: 0 };
  }

  const travel = interiorMotionRanges.pan[intensity] / 100;
  // A centered origin plus 1 + travel covers the whole frame at both ends.
  // Contain keeps its configured letterboxing instead of silently becoming cover.
  const scale = fit === "cover" ? 1 + travel : 1;
  const offset = travel / 2 * (2 * eased - 1);
  return motion === "pan-x"
    ? { scale, x: offset * 100, y: 0, origin: "50% 50%" }
    : { scale, x: 0, y: offset * 100, origin: "50% 50%" };
}

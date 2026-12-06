import type { MotionId, SceneSpec } from "./scene-registry.ts";

const unit = (value: number) => Math.min(1, Math.max(0, value));
const easeOut = (value: number) => 1 - (1 - value) ** 3;
const still = { scale: 1, x: 0, y: 0, hidden: 0 };

const motionFrames = {
  static: () => still,
  "zoom-in": (t: number) => ({ ...still, scale: 1 + 0.08 * t }),
  "zoom-out": (t: number) => ({ ...still, scale: 1.08 - 0.08 * t }),
  // At scale 1.12 the image overhang is 6% per edge. A 5% pan stays inside it.
  "pan-x": (t: number) => ({ ...still, scale: 1.12, x: 5 * (2 * t - 1) }),
  "pan-y": (t: number) => ({ ...still, scale: 1.12, y: 5 * (2 * t - 1) }),
  reveal: (_t: number, frame: number, duration: number) =>
    ({ ...still, hidden: duration === 1 ? 0 : 100 * (1 - easeOut(unit(frame / Math.min(12, duration - 1)))) }),
};

export function motionAt(id: MotionId, frame: number, duration: number) {
  return motionFrames[id](unit(frame / Math.max(1, duration - 1)), frame, duration);
}

const transitionFrames = {
  cut: () => ({}),
  crossfade: (t: number) => ({ opacity: t }),
  reveal: (t: number) => ({ clipPath: `inset(${100 * (1 - easeOut(t))}% 0 0 0)` }),
};

export function transitionAt(id: SceneSpec["transition"]["id"], frame: number, overlap: number) {
  return overlap < 2 || frame >= overlap ? {} : transitionFrames[id](unit(frame / (overlap - 1)));
}

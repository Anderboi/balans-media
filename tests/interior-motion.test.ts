import assert from "node:assert/strict";
import test from "node:test";
import { interiorMotionAt, interiorMotionRanges, operatorEase } from "../src/lib/video/interior-motion.ts";

const approx = (actual: number, expected: number, epsilon = 1e-9) =>
  assert.ok(Math.abs(actual - expected) <= epsilon, `${actual} !== ${expected}`);

test("motion ranges match the approved presets", () => {
  assert.deepEqual(interiorMotionRanges.zoomIn, { soft: 3, medium: 8, strong: 15 });
  assert.deepEqual(interiorMotionRanges.zoomOut, { soft: 4, medium: 8, strong: 15 });
  assert.deepEqual(interiorMotionRanges.pan, { soft: 7, medium: 12, strong: 18 });
});

test("operator easing is gentle but does not stop at the end", () => {
  assert.equal(operatorEase(0), 0);
  approx(operatorEase(0.5), 0.5);
  assert.equal(operatorEase(1), 1);
  assert.ok(operatorEase(0.01) > 0);
  assert.ok(operatorEase(1) - operatorEase(0.99) > 0.001);
});

test("zoom-in and zoom-out reach the exact intensity endpoints", () => {
  for (const [intensity, end] of [["soft", 1.03], ["medium", 1.08], ["strong", 1.15]] as const) {
    assert.deepEqual(interiorMotionAt("zoom-in", intensity, 0), { scale: 1, x: 0, y: 0 });
    assert.equal(interiorMotionAt("zoom-in", intensity, 1).scale, end);
  }
  for (const [intensity, start] of [["soft", 1.04], ["medium", 1.08], ["strong", 1.15]] as const) {
    assert.equal(interiorMotionAt("zoom-out", intensity, 0).scale, start);
    assert.equal(interiorMotionAt("zoom-out", intensity, 1).scale, 1);
  }
});

test("pan travel and cover compensation keep the frame filled", () => {
  for (const [intensity, travel] of [["soft", 7], ["medium", 12], ["strong", 18]] as const) {
    const start = interiorMotionAt("pan-x", intensity, 0, "cover");
    const end = interiorMotionAt("pan-x", intensity, 1, "cover");
    approx(start.x, -travel / 2);
    approx(end.x, travel / 2);
    assert.equal(start.scale, 1 + travel / 100);
    assert.equal(start.origin, "50% 50%");
    assert.ok(Math.abs(start.x) <= (start.scale - 1) * 50 + 1e-9);
    const vertical = interiorMotionAt("pan-y", intensity, 1, "cover");
    approx(vertical.y, travel / 2);
    approx(vertical.x, 0);
  }
});

test("contain keeps its own scale and is not converted to cover", () => {
  const pan = interiorMotionAt("pan-x", "strong", 0.5, "contain");
  assert.equal(pan.scale, 1);
  approx(pan.x, 0);
  const still = interiorMotionAt("still", "strong", 0.5, "contain");
  assert.deepEqual(still, { scale: 1, x: 0, y: 0 });
});

test("focus does not change motion geometry and extremes stay covered", () => {
  for (const progress of [0, 0.25, 0.5, 0.75, 1]) {
    const motion = interiorMotionAt("pan-x", "strong", progress, "cover");
    assert.ok(Math.abs(motion.x) <= interiorMotionRanges.pan.strong / 2);
    assert.ok(motion.scale >= 1 + interiorMotionRanges.pan.strong / 100);
  }
});

test("legacy media without intensity keeps the exact old motion", () => {
  assert.equal(interiorMotionAt("zoom-in", undefined, 1).scale, 1.03);
  assert.equal(interiorMotionAt("zoom-out", undefined, 0).scale, 1.04);
  const panStart = interiorMotionAt("pan-x", undefined, 0);
  const panQuarter = interiorMotionAt("pan-x", undefined, 0.25);
  assert.equal(panStart.scale, 1.12);
  assert.equal(panStart.x, -3.5);
  assert.equal(panQuarter.x, -1.75);
  assert.equal(panStart.origin, undefined);
});

test("still never moves regardless of intensity", () => {
  for (const intensity of ["soft", "medium", "strong"] as const) {
    assert.deepEqual(interiorMotionAt("still", intensity, 0.5), { scale: 1, x: 0, y: 0 });
  }
});

import assert from "node:assert/strict";
import test from "node:test";
import {
  balansSafeGrid, boxesOverlap, isPlatformSafeZone, platformCoveredBoxes, platformSafeZones,
  platformGuideDisclaimer, safeZoneHints, safeZoneLabels, safeZoneModes, safeZonePoints, type SafeZoneBox,
} from "../src/lib/video/safe-zones.ts";

const editorialFinalTextBoxes: Record<string, SafeZoneBox> = {
  title: { left: 108, top: 220, width: 864, height: 230 },
  list: { left: 108, top: 1070, width: 864, height: 300 },
  footer: { left: 108, top: 1518, width: 864, height: 54 },
  safeBody: { left: 120, top: 300, width: 600, height: 200 },
};

test("safe zone modes expose off, Balans Grid, Instagram Reels and TikTok", () => {
  assert.deepEqual([...safeZoneModes], ["off", "balans", "instagram", "tiktok"]);
  assert.equal(safeZoneLabels.balans, "Balans Grid");
  assert.equal(safeZoneLabels.instagram, "Instagram Reels");
  assert.equal(safeZoneLabels.tiktok, "TikTok");
  assert.match(safeZoneHints.instagram, /Ориентировочно/);
  assert.match(safeZoneHints.tiktok, /Ориентировочно/);
  assert.match(platformGuideDisclaimer, /органических постов/);
});

test("Balans grid keeps the required 1080 × 1920 geometry", () => {
  assert.deepEqual(balansSafeGrid, {
    width: 1080, height: 1920, margin: 108, textTop: 250, textBottom: 1350, finalBottom: 1560,
  });
});

test("Instagram Reels guide uses the published 14/35/6 percentages and buttons corner", () => {
  const instagram = platformSafeZones.instagram;
  assert.equal(instagram.top, 269);
  assert.equal(instagram.bottom, 672);
  assert.equal(instagram.side, 65);
  assert.equal(instagram.top, Math.round(1920 * 0.14));
  assert.equal(instagram.bottom, Math.round(1920 * 0.35));
  assert.equal(instagram.side, Math.round(1080 * 0.06));
  assert.equal(safeZonePoints(instagram.safe), "65,269 1015,269 1015,1152 853,1152 853,1248 65,1248");
  assert.deepEqual(instagram.buttons, { left: 853, top: 1152, width: 227, height: 768, label: "кнопки" });
  assert.equal(isPlatformSafeZone("instagram"), true);
  assert.equal(isPlatformSafeZone("balans"), false);
});

test("TikTok guide uses the 240/660/120 values and the 300 px buttons column", () => {
  const tiktok = platformSafeZones.tiktok;
  assert.equal(tiktok.top, 240);
  assert.equal(tiktok.bottom, 660);
  assert.equal(tiktok.side, 120);
  assert.equal(safeZonePoints(tiktok.safe), "120,240 960,240 960,840 780,840 780,1260 120,1260");
  assert.deepEqual(tiktok.buttons, { left: 780, top: 840, width: 300, height: 1080, label: "кнопки" });
});

test("covered platform boxes stay inside the 1080 × 1920 canvas", () => {
  for (const mode of ["instagram", "tiktok"] as const) {
    const boxes = platformCoveredBoxes(mode);
    assert.equal(boxes.length, 5);
    for (const box of boxes) {
      assert.ok(box.left >= 0 && box.top >= 0);
      assert.ok(box.left + box.width <= balansSafeGrid.width);
      assert.ok(box.top + box.height <= balansSafeGrid.height);
    }
  }
});

test("editorial V2 final text boxes intersect both platform guides", () => {
  for (const mode of ["instagram", "tiktok"] as const) {
    const covered = platformCoveredBoxes(mode);
    assert.ok(covered.some((box) => boxesOverlap(editorialFinalTextBoxes.title, box)), `${mode}: title`);
    assert.ok(covered.some((box) => boxesOverlap(editorialFinalTextBoxes.list, box)), `${mode}: list`);
    assert.ok(covered.some((box) => boxesOverlap(editorialFinalTextBoxes.footer, box)), `${mode}: footer`);
    assert.ok(!covered.some((box) => boxesOverlap(editorialFinalTextBoxes.safeBody, box)), `${mode}: safe body`);
  }
});

test("Instagram buttons corner affects the right side of the final scene", () => {
  const rightAlignedBrand: SafeZoneBox = { left: 832, top: 1540, width: 140, height: 32 };
  const covered = platformCoveredBoxes("instagram");
  assert.ok(covered.some((box) => boxesOverlap(rightAlignedBrand, box)));
});

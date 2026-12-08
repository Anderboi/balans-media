import assert from "node:assert/strict";
import test from "node:test";
import { buildInteriorPlan } from "../src/lib/video/interior-plan.ts";
import { coverMetadataLines, coverTextPositions, coverUsesLegacyLayout, coverVeilGradient, formatAreaM2, legacyCoverTextPositions } from "../src/lib/video/interior-cover.ts";
import {
  interiorTemplate, newInteriorMedia, newInteriorSettings, newProject, videoProjectSchema,
  newInteriorScene, type InteriorCover, type VideoAsset, type VideoProject,
} from "../src/lib/video/model.ts";

const imageId = "00000000-0000-4000-8000-000000000001";
const image: VideoAsset = { id: imageId, name: "room.jpg", kind: "image", durationMs: null };

function cover(overrides: Partial<InteriorCover> = {}): InteriorCover {
  return { ...newInteriorSettings().cover, ...overrides };
}

function project(overrides: Partial<InteriorCover> = {}, extra: Partial<VideoProject> = {}): VideoProject {
  const settings = newInteriorSettings();
  settings.cover = { ...settings.cover, media: { ...newInteriorMedia("cover"), assetId: imageId }, ...overrides };
  return videoProjectSchema.parse({
    ...newProject("Interior"), motionTemplateId: interiorTemplate, videoTemplateId: interiorTemplate,
    assets: [image], interior: settings, ...extra,
  });
}

test("cover defaults are light, full veil and an enabled divider", () => {
  const settings = newInteriorSettings();
  assert.equal(settings.cover.theme, "light");
  assert.equal(settings.cover.veilIntensity, 100);
  assert.equal(settings.cover.divider, true);
  assert.equal(settings.cover.areaM2, null);
  assert.equal(settings.cover.objectType, "Частный интерьер");
  assert.equal(settings.cover.projectName, "");
});

test("area formatting keeps fractions and never duplicates the unit", () => {
  assert.equal(formatAreaM2(87), "87 м²");
  assert.equal(formatAreaM2(87.5), "87,5 м²");
  assert.equal(formatAreaM2(87.25), "87,25 м²");
  assert.match(formatAreaM2(1234.5), /^1\s?234,5 м²$/u);
});

test("metadata joins city and area with one separator and omits empty parts", () => {
  assert.deepEqual(coverMetadataLines(cover({ objectType: "Частный интерьер", city: "Москва", areaM2: 87, projectName: "Сидней Сити" })),
    ["ЧАСТНЫЙ ИНТЕРЬЕР", "Москва · 87 м²", "Сидней Сити"]);
  assert.deepEqual(coverMetadataLines(cover({ objectType: "Частный интерьер", city: "Москва" })),
    ["ЧАСТНЫЙ ИНТЕРЬЕР", "Москва"]);
  assert.deepEqual(coverMetadataLines(cover({ objectType: "Частный интерьер", areaM2: 87.5 })),
    ["ЧАСТНЫЙ ИНТЕРЬЕР", "87,5 м²"]);
  assert.deepEqual(coverMetadataLines(cover({ objectType: "", eyebrow: "", area: "", location: "", project: "",
    city: "", areaM2: null, projectName: "" })), []);
});

test("legacy metadata keeps the old order until a new field is used", () => {
  const legacy = cover({ objectType: "", eyebrow: "Частный интерьер", area: "168 м²",
    location: "Москва, Патриаршие", project: "Бюро «Точка»", areaM2: null, city: "", projectName: "" });
  assert.deepEqual(coverMetadataLines(legacy), ["Частный интерьер · 168 м² · Москва, Патриаршие", "Бюро «Точка»"]);
  assert.deepEqual(coverMetadataLines({ ...legacy, city: "Москва" }),
    ["Частный интерьер", "Москва · 168 м²", "Бюро «Точка»"]);
  assert.deepEqual(coverMetadataLines({ ...legacy, areaM2: 90.5 }),
    ["Частный интерьер", "Москва, Патриаршие · 90,5 м²", "Бюро «Точка»"]);
});

test("legacy area text is not parsed into the numeric field", () => {
  const settings = newInteriorSettings();
  settings.cover = { ...settings.cover, media: { ...newInteriorMedia("cover"), assetId: imageId },
    eyebrow: "Частный интерьер", area: "87 м²", location: "Москва", project: "Сидней Сити",
    objectType: "", city: "", areaM2: null, projectName: "" };
  const plan = buildInteriorPlan(project({ ...settings.cover }));
  assert.equal(plan.interior?.cover?.metaLines.length, 2);
  assert.equal(settings.cover.areaM2, null);
});

test("cover text positions close the gap when metadata or title is absent", () => {
  assert.deepEqual(coverTextPositions(0, true, true), { metaTop: 276, metaStep: 34, metaBottom: 276, dividerY: null, titleTop: 276 });
  assert.deepEqual(coverTextPositions(1, true, true), { metaTop: 276, metaStep: 34, metaBottom: 306, dividerY: 320, titleTop: 346 });
  assert.deepEqual(coverTextPositions(2, false, true), { metaTop: 276, metaStep: 34, metaBottom: 340, dividerY: null, titleTop: null });
  assert.equal(coverTextPositions(2, true, false).dividerY, null);
  assert.equal(coverTextPositions(2, true, false).titleTop, 358);
});

test("veil intensity scales alpha only and reaches zero", () => {
  assert.equal(coverVeilGradient("#F3F0E8", 0), null);
  assert.match(coverVeilGradient("#F3F0E8", 100) ?? "", /rgba\(243,240,232,0\.96\) 0px/);
  assert.match(coverVeilGradient("#F3F0E8", 50) ?? "", /rgba\(243,240,232,0\.48\) 0px/);
  assert.match(coverVeilGradient("#201F1B", 100) ?? "", /rgba\(32,31,27,0\.96\) 0px/);
});

test("theme and intensity validate their bounds and roundtrip", () => {
  const valid = project({ theme: "dark", veilIntensity: 35, areaM2: 87.5 });
  const reopened = videoProjectSchema.parse(JSON.parse(JSON.stringify(valid)));
  assert.equal(reopened.interior?.cover.theme, "dark");
  assert.equal(reopened.interior?.cover.veilIntensity, 35);
  assert.equal(reopened.interior?.cover.areaM2, 87.5);
  assert.throws(() => project({ theme: "sepia" as never }));
  assert.throws(() => project({ veilIntensity: 37 }));
  assert.throws(() => project({ veilIntensity: 105 }));
});

test("cover theme and veil do not change scene timing", () => {
  const light = buildInteriorPlan(project({ theme: "light", veilIntensity: 100 }));
  const dark = buildInteriorPlan(project({ theme: "dark", veilIntensity: 0 }));
  assert.deepEqual(light.scenes.map(({ from, duration }) => [from, duration]), dark.scenes.map(({ from, duration }) => [from, duration]));
  assert.equal(light.duration, dark.duration);
  assert.equal(dark.interior?.cover?.theme, "dark");
  assert.equal(dark.interior?.cover?.veilIntensity, 0);
});

test("old projects without new cover fields still get metadata", () => {
  const oldCover = {
    enabled: true, media: { ...newInteriorMedia("cover"), assetId: imageId },
    eyebrow: "Частный интерьер", title: "Тихий свет", area: "168 м²", location: "Москва", project: "Проект бюро «Точка»",
  };
  const settings = newInteriorSettings();
  settings.cover = { ...oldCover } as InteriorCover;
  const parsed = videoProjectSchema.parse({
    ...newProject("Interior"), motionTemplateId: interiorTemplate, videoTemplateId: interiorTemplate,
    assets: [image], interior: settings,
  });
  const plan = buildInteriorPlan(parsed);
  assert.deepEqual(plan.interior?.cover?.metaLines, ["Частный интерьер · 168 м² · Москва", "Проект бюро «Точка»"]);
  assert.equal(plan.interior?.cover?.legacyLayout, true);
  assert.equal(plan.interior?.cover?.theme, "light");
  assert.equal(plan.interior?.cover?.veilIntensity, 100);
  assert.equal(plan.interior?.cover?.divider, true);
});

test("legacy projects keep the old two-line title position", () => {
  const old = cover({ metadataVersion: 1, objectType: "", city: "", areaM2: null, projectName: "",
    eyebrow: "Частный интерьер", area: "168 м²", location: "Москва", project: "Бюро" });
  assert.equal(coverUsesLegacyLayout(old), true);
  assert.deepEqual(legacyCoverTextPositions(2, true, true), {
    metaTop: 276, metaStep: 34, metaBottom: 340, dividerY: 352, titleTop: 372,
  });
  assert.equal(coverUsesLegacyLayout(cover()), false);
});

test("cover styling leaves BPM timing and scene boundaries untouched", () => {
  const musicId = "00000000-0000-4000-8000-000000000002";
  const make = (theme: "light" | "dark", intensity: number) => {
    const settings = newInteriorSettings();
    settings.cover = { ...settings.cover, media: { ...newInteriorMedia("cover"), assetId: imageId }, theme, veilIntensity: intensity };
    settings.scenes = [newInteriorScene("space", imageId), newInteriorScene("detail", imageId)];
    settings.music.rhythm = { enabled: true, bpm: 96, firstBeatMs: 0, syncOffsetMs: 100,
      beats: { cover: 4, space: 4, detail: 3, perspective: 4, atmosphere: 6, outro: 4 } };
    return videoProjectSchema.parse({
      ...newProject("Interior"), motionTemplateId: interiorTemplate, videoTemplateId: interiorTemplate,
      assets: [image, { id: musicId, name: "click.wav", kind: "audio", durationMs: 30_000 }],
      music: { assetId: musicId, gain: 0.5 }, interior: settings,
    });
  };
  const light = buildInteriorPlan(make("light", 100));
  const dark = buildInteriorPlan(make("dark", 0));
  assert.deepEqual(light.scenes.map(({ label, from, duration }) => [label, from, duration]),
    dark.scenes.map(({ label, from, duration }) => [label, from, duration]));
  assert.equal(light.duration, dark.duration);
  assert.equal(light.audio[0].duration, dark.audio[0].duration);
});

test("Latin object type and project name keep their script and order", () => {
  assert.deepEqual(coverMetadataLines(cover({ objectType: "Private interior", city: "Sydney",
    areaM2: 120.5, projectName: "Sydney City Interior Studio" })),
    ["PRIVATE INTERIOR", "Sydney · 120,5 м²", "Sydney City Interior Studio"]);
});

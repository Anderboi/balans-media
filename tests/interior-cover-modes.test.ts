import assert from "node:assert/strict";
import test from "node:test";
import {
  coverMinimalMetadataLines, coverReadingMinimumMs, minimalCoverShadowGradient, minimalCoverTextPositions,
} from "../src/lib/video/interior-cover.ts";
import { buildInteriorPlan } from "../src/lib/video/interior-plan.ts";
import {
  interiorTemplate, minInteriorCoverMs, newInteriorMedia, newInteriorSettings, newProject,
  videoProjectSchema, type InteriorCover, type InteriorCoverAppearance, type InteriorCoverStyle,
  type VideoAsset, type VideoProject,
} from "../src/lib/video/model.ts";

const imageId = "00000000-0000-4000-8000-000000000011";
const musicId = "00000000-0000-4000-8000-000000000012";
const image: VideoAsset = { id: imageId, name: "room.jpg", kind: "image", durationMs: null };
const music: VideoAsset = { id: musicId, name: "click.wav", kind: "audio", durationMs: 30_000 };

function cover(overrides: Partial<InteriorCover> = {}): InteriorCover {
  return { ...newInteriorSettings().cover, ...overrides };
}

function project(overrides: Partial<InteriorCover> = {}): VideoProject {
  const settings = newInteriorSettings();
  settings.cover = { ...settings.cover, media: { ...newInteriorMedia("cover"), assetId: imageId }, ...overrides };
  return videoProjectSchema.parse({
    ...newProject("Interior"), motionTemplateId: interiorTemplate, videoTemplateId: interiorTemplate,
    assets: [image], interior: settings,
  });
}

function synced(style: InteriorCoverStyle, appearance: InteriorCoverAppearance = "instant"): VideoProject {
  const settings = newInteriorSettings();
  settings.cover = { ...settings.cover, media: { ...newInteriorMedia("cover"), assetId: imageId }, style, textAppearance: appearance };
  settings.music.rhythm = { enabled: true, bpm: 96, firstBeatMs: 0, syncOffsetMs: 0,
    beats: { cover: 2, space: 4, detail: 3, perspective: 4, atmosphere: 6, outro: 4 } };
  return videoProjectSchema.parse({
    ...newProject("Interior"), motionTemplateId: interiorTemplate, videoTemplateId: interiorTemplate,
    assets: [image, music], music: { assetId: musicId, gain: 0.5 }, interior: settings,
  });
}

test("new cover styles and appearances have compatibility defaults", () => {
  const settings = newInteriorSettings();
  assert.equal(settings.cover.style, "editorial");
  assert.equal(settings.cover.textAppearance, "fade");
  assert.equal(minInteriorCoverMs, 1500);
  assert.throws(() => project({ style: "cinematic" as never }));
  assert.throws(() => project({ textAppearance: "slide" as never }));
});

test("Minimal omits only a project line that repeats the title", () => {
  assert.deepEqual(coverMinimalMetadataLines(cover({ style: "minimal", title: "Сидней Сити", projectName: "Сидней Сити" })),
    ["ЧАСТНЫЙ ИНТЕРЬЕР"]);
  assert.deepEqual(coverMinimalMetadataLines(cover({ style: "minimal", title: "Сидней Сити", projectName: "Другой проект" })),
    ["ЧАСТНЫЙ ИНТЕРЬЕР", "Другой проект"]);
  assert.deepEqual(coverMinimalMetadataLines(cover({ style: "minimal", title: "Москва", city: "Москва", projectName: "" })),
    ["ЧАСТНЫЙ ИНТЕРЬЕР", "Москва"]);
  assert.deepEqual(coverMinimalMetadataLines(cover({ style: "minimal", title: "Moscow", city: "Sydney", projectName: "Moscow" })),
    ["ЧАСТНЫЙ ИНТЕРЬЕР", "Sydney"]);
});

test("Minimal text positions stay inside Y 300–800 and do not overlap", () => {
  const one = minimalCoverTextPositions(52, 106, true, true, true);
  assert.equal(one.metaTop, 300);
  assert.ok(one.dividerY !== null && one.dividerY >= one.metaBottom);
  assert.ok(one.titleTop !== null && one.titleTop >= one.dividerY! + 18);
  assert.equal(one.fits, true);

  const noMeta = minimalCoverTextPositions(0, 212, false, true, true);
  assert.equal(noMeta.titleTop, 300);
  assert.equal(noMeta.fits, true);

  const tooTall = minimalCoverTextPositions(208, 318, true, true, true);
  assert.equal(tooTall.fits, false);
});

test("Minimal shadow is local, soft and intensity-driven", () => {
  assert.equal(minimalCoverShadowGradient("#F3F0E8", 0), null);
  assert.match(minimalCoverShadowGradient("#F3F0E8", 100)?.background ?? "", /rgba\(243,240,232,0\.55\)/);
  assert.match(minimalCoverShadowGradient("#201F1B", 50)?.background ?? "", /rgba\(32,31,27,0\.2\)/);
});

test("reading minimums distinguish Editorial, Minimal and Pure", () => {
  assert.equal(coverReadingMinimumMs(cover({ style: "editorial", title: "Очень длинный заголовок" })), 2000);
  assert.equal(coverReadingMinimumMs(cover({ style: "pure", title: "Очень длинный заголовок" })), 1500);
  assert.ok(coverReadingMinimumMs(cover({ style: "minimal", title: "Очень длинный заголовок квартиры", city: "Москва", areaM2: 120 })) > 2000);
  assert.equal(coverReadingMinimumMs(cover({ style: "minimal", title: "Дом" })), 1500);
});

test("new styles roundtrip and keep the legacy Editorial shape", () => {
  const reopened = videoProjectSchema.parse(JSON.parse(JSON.stringify(project({ style: "minimal", textAppearance: "instant" }))));
  assert.equal(reopened.interior?.cover.style, "minimal");
  assert.equal(reopened.interior?.cover.textAppearance, "instant");
  const old = videoProjectSchema.parse({
    ...newProject("Interior"), motionTemplateId: interiorTemplate, videoTemplateId: interiorTemplate,
    assets: [image], interior: { ...newInteriorSettings(), cover: {
      enabled: true, media: { ...newInteriorMedia("cover"), assetId: imageId },
      eyebrow: "Частный интерьер", title: "Тихий свет", area: "168 м²", location: "Москва", project: "Бюро",
    } },
  });
  assert.equal(old.interior?.cover.style, "editorial");
  assert.equal(old.interior?.cover.textAppearance, "fade");
});

test("Minimal uses 1.5 s BPM minimum while Editorial keeps 2 s", () => {
  const editorial = buildInteriorPlan(synced("editorial", "fade"));
  const minimal = buildInteriorPlan(synced("minimal", "instant"));
  const pure = buildInteriorPlan(synced("pure", "instant"));
  assert.equal(editorial.scenes[0].duration, 75);
  assert.equal(minimal.scenes[0].duration, 56);
  assert.equal(pure.scenes[0].duration, 56);
  assert.equal(minimal.interior?.cover?.style, "minimal");
  assert.equal(minimal.interior?.cover?.textAppearance, "instant");
  assert.equal(editorial.interior?.cover?.style, "editorial");
});

test("Pure keeps text data in the plan while hiding it at render time", () => {
  const plan = buildInteriorPlan(project({ style: "pure", title: "Тихий свет", projectName: "Сидней Сити" }));
  assert.equal(plan.interior?.cover?.style, "pure");
  assert.equal(plan.interior?.cover?.title, "Тихий свет");
  assert.deepEqual(plan.interior?.cover?.metaLines, ["ЧАСТНЫЙ ИНТЕРЬЕР", "Сидней Сити"]);
  assert.equal(plan.interior?.cover?.media.durationMs, 2400);
});

test("old projects without the style field keep Editorial and its 2 s BPM minimum", () => {
  const settings = newInteriorSettings();
  const { style, textAppearance, ...legacyCover } = settings.cover;
  void style;
  void textAppearance;
  settings.cover = { ...legacyCover, media: { ...newInteriorMedia("cover"), assetId: imageId },
    title: "Тихий свет", eyebrow: "Частный интерьер", area: "168 м²", location: "Москва", project: "Бюро" } as InteriorCover;
  settings.music.rhythm = { enabled: true, bpm: 96, firstBeatMs: 0, syncOffsetMs: 0,
    beats: { cover: 2, space: 4, detail: 3, perspective: 4, atmosphere: 6, outro: 4 } };
  const parsed = videoProjectSchema.parse({ ...newProject("Interior"), motionTemplateId: interiorTemplate,
    videoTemplateId: interiorTemplate, assets: [image, music], music: { assetId: musicId, gain: 0.5 }, interior: settings });
  const plan = buildInteriorPlan(parsed);
  assert.equal(parsed.interior?.cover.style, "editorial");
  assert.equal(plan.interior?.cover?.style, "editorial");
  assert.equal(plan.scenes[0].duration, 75);
});

test("Pure accepts a 1.5 second cover", () => {
  const plan = buildInteriorPlan(project({ style: "pure",
    media: { ...newInteriorMedia("cover"), assetId: imageId, durationMs: 1500 } }));
  assert.equal(plan.scenes[0].duration, 45);
  assert.equal(plan.duration, 45);
});

test("long city and area split into separate lines without a dangling separator", () => {
  const lines = coverMinimalMetadataLines(cover({ style: "minimal", title: "Тихий свет",
    objectType: "Частный интерьер", city: "Москва, Патриаршие пруды", areaM2: 128.5, projectName: "Студия" }));
  assert.deepEqual(lines, ["ЧАСТНЫЙ ИНТЕРЬЕР", "Москва, Патриаршие пруды", "128,5 м²", "Студия"]);
  assert.ok(lines.every((line) => !line.endsWith("·")));
});

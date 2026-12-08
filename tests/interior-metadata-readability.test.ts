import assert from "node:assert/strict";
import test from "node:test";
import { coverMetadataParts, coverReadingMinimumMs, coverTextLayout } from "../src/lib/video/interior-cover.ts";
import { buildInteriorPlan } from "../src/lib/video/interior-plan.ts";
import { motionDesign } from "../src/lib/video/motion-design.ts";
import {
  interiorTemplate, newInteriorMedia, newInteriorSettings, newProject, videoProjectSchema,
  type InteriorCover, type VideoProject,
} from "../src/lib/video/model.ts";

const imageId = "00000000-0000-4000-8000-000000000081";
const image = { id: imageId, name: "room.jpg", kind: "image" as const, durationMs: null };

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

test("metadata typography is hierarchical", () => {
  const metadata = motionDesign.interiorCover.metadata;
  assert.deepEqual({ typeSize: metadata.typeSize, typeMin: metadata.typeMin },
    { typeSize: 26, typeMin: 24 });
  assert.deepEqual({ size: metadata.size, min: metadata.min, lineRatio: metadata.lineRatio },
    { size: 36, min: 34, lineRatio: 1.26 });
  assert.equal(metadata.typeLetterSpacing, 0.12);
  assert.equal(metadata.letterSpacing, 0.04);
  assert.equal(motionDesign.interiorCover.layout.titleSize, 140);
  assert.equal(motionDesign.interiorCover.minimal.title.size, 140);
});

test("new projects hide objectType by default, old projects keep it visible", () => {
  assert.equal(newInteriorSettings().cover.showObjectType, false);
  const parsed = videoProjectSchema.parse({
    ...newProject("Interior"), motionTemplateId: interiorTemplate, videoTemplateId: interiorTemplate,
    assets: [image], interior: {
      ...newInteriorSettings(),
      cover: { enabled: true, media: { ...newInteriorMedia("cover"), assetId: imageId },
        eyebrow: "Частный интерьер", title: "Тихий свет", area: "168 м²", location: "Москва", project: "Бюро" },
    },
  });
  assert.equal(parsed.interior?.cover.showObjectType, true);
  const parts = coverMetadataParts(parsed.interior!.cover);
  assert.equal(parts.showObjectType, true);
  assert.equal(parts.objectType, "Частный интерьер");
});

test("the toggle keeps objectType data and removes its line", () => {
  const shown = cover({ showObjectType: true, objectType: "Частный интерьер", title: "Тихий свет" });
  const hidden = { ...shown, showObjectType: false };
  assert.equal(coverMetadataParts(shown).showObjectType, true);
  assert.equal(coverMetadataParts(hidden).showObjectType, false);
  assert.equal(coverMetadataParts(hidden).objectType, "ЧАСТНЫЙ ИНТЕРЬЕР");
  assert.equal(coverMetadataParts(hidden).place, "");
  assert.equal(coverMetadataParts(hidden).project, "");
});

test("metadata parts preserve the legacy area/location order and dedupe project", () => {
  const parts = coverMetadataParts(cover({
    metadataVersion: 1, showObjectType: true, objectType: "", city: "", areaM2: null, projectName: "",
    eyebrow: "Частный интерьер", area: "168 м²", location: "Москва, Патриаршие", project: "Тихий свет", title: "Тихий свет",
  }));
  assert.equal(parts.objectType, "Частный интерьер");
  assert.equal(parts.place, "168 м² · Москва, Патриаршие");
  assert.equal(parts.project, "");
});

test("long place metadata wraps without a trailing separator", () => {
  const parts = coverMetadataParts(cover({
    showObjectType: true, objectType: "Частный интерьер", city: "Москва, Патриаршие пруды",
    areaM2: 128.5, projectName: "Студия", title: "Тихий свет",
  }));
  assert.equal(parts.place, "Москва, Патриаршие пруды\n128,5 м²");
  assert.ok(!parts.place.split("\n").some((line) => line.endsWith("·")));
});

test("vertical layout uses the actual block heights", () => {
  const full = coverTextLayout("minimal", { objectType: 39, place: 104, project: 52, title: 106 }, true, true);
  assert.equal(full.objectTypeTop, 300);
  assert.equal(full.placeTop, 300 + 39 + 8);
  assert.equal(full.projectTop, 300 + 39 + 8 + 104 + 6);
  assert.equal(full.metaBottom, 300 + 39 + 8 + 104 + 6 + 52);
  assert.equal(full.dividerY, full.metaBottom + 16);
  assert.equal(full.titleTop, full.dividerY! + 18);
  assert.equal(full.fits, true);

  const noType = coverTextLayout("minimal", { objectType: 0, place: 52, project: 0, title: 106 }, true, true);
  assert.equal(noType.placeTop, 300);
  assert.equal(noType.metaBottom, 352);
  assert.equal(noType.titleTop, 352 + 16 + 18);

  const noMeta = coverTextLayout("editorial", { objectType: 0, place: 0, project: 0, title: 212 }, true, true);
  assert.equal(noMeta.titleTop, 276);
  assert.equal(noMeta.dividerY, null);
});

test("plan metadata reflects the toggle without deleting text", () => {
  const visible = buildInteriorPlan(project({ showObjectType: true, objectType: "Частный интерьер", title: "Тихий свет" }));
  const hidden = buildInteriorPlan(project({ showObjectType: false, objectType: "Частный интерьер", title: "Тихий свет" }));
  assert.equal(visible.interior?.cover?.meta.showObjectType, true);
  assert.equal(hidden.interior?.cover?.meta.showObjectType, false);
  assert.equal(hidden.interior?.cover?.meta.objectType, "ЧАСТНЫЙ ИНТЕРЬЕР");
  assert.deepEqual(hidden.interior?.cover?.metaLines, ["ЧАСТНЫЙ ИНТЕРЬЕР"]);
});

test("showObjectType survives JSON roundtrip for both defaults", () => {
  const fresh = videoProjectSchema.parse(JSON.parse(JSON.stringify(project({ showObjectType: false }))));
  assert.equal(fresh.interior?.cover.showObjectType, false);
  const old = videoProjectSchema.parse(JSON.parse(JSON.stringify(project({ showObjectType: true }))));
  assert.equal(old.interior?.cover.showObjectType, true);
});

test("reading minimum grows with visible text height", () => {
  const short = cover({ style: "minimal", showObjectType: false, title: "Дом" });
  const long = cover({ style: "editorial", showObjectType: true, objectType: "Частный интерьер",
    city: "Москва, Патриаршие пруды", areaM2: 128.5, projectName: "Студия Сидней Сити и партнёры",
    title: "Квартира, где архитектура говорит тихо и не спешит" });
  assert.equal(coverReadingMinimumMs(short), 1500);
  assert.ok(coverReadingMinimumMs(long) > 2000);
});

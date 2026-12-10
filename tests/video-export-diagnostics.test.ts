import assert from "node:assert/strict";
import test from "node:test";
import {
  diagnoseExport, ExportDiagnosticError, planAudioSummary, planHasAudio,
  type CanRenderCheck, type ExportEnvironment,
} from "../src/video/export-diagnostics.ts";
import type { EditAudio, EditPlan, EditScene } from "../src/lib/video/edit-plan.ts";
import {
  editorialTemplate, editorialV2Template, interiorTemplate, materialsV2Template,
} from "../src/lib/video/model.ts";
import { universalTemplate } from "../src/lib/video/scene-plan.ts";

const environment: ExportEnvironment = {
  secureContext: true,
  videoEncoder: true,
  audioEncoder: true,
  userAgent: "test-agent",
};
const bitrate = { videoBitrate: 12_000_000, audioBitrate: 192_000, sampleRate: 48_000 };

function scene(overrides: Partial<EditScene> = {}): EditScene {
  return {
    id: "scene", assetId: "asset", kind: "video", title: "", from: 0, duration: 90,
    trim: 0, mediaFrames: 90, overlap: 0, fit: "cover", focusX: 50, focusY: 50,
    zoom: false, loop: false, ...overrides,
  };
}

function track(overrides: Partial<EditAudio> = {}): EditAudio {
  return { role: "music", assetId: "music", from: 0, duration: 60, fade: 0, gain: 0.25, ...overrides };
}

function plan(templateId: EditPlan["template"]["id"], scenes: EditScene[] = [], audio: EditAudio[] = []): EditPlan {
  return {
    schemaVersion: 1, template: { id: templateId, version: 1 }, width: 1080, height: 1920,
    fps: 30, duration: 90, title: "", brandingProfileId: "balans", scenes, audio, captions: [], issues: [],
  };
}

function check(overrides: Partial<CanRenderCheck> = {}): CanRenderCheck {
  return {
    canRender: true, issues: [], resolvedVideoCodec: "h264",
    resolvedAudioCodec: "aac", resolvedOutputTarget: "arraybuffer", ...overrides,
  };
}

test("hasAudio учитывает видео-звук только у Material Editorial V1 и Interior Showcase", () => {
  assert.equal(planHasAudio(plan(editorialTemplate, [scene({ volume: 0.5 })])), true);
  assert.equal(planHasAudio(plan(editorialTemplate, [scene({ volume: 0 })])), false);
  assert.equal(planHasAudio(plan(editorialV2Template, [scene({ volume: 0.5 })])), false);
  assert.equal(planHasAudio(plan(interiorTemplate, [scene({ volume: 0.5 })])), true);
  assert.equal(planHasAudio(plan(interiorTemplate, [scene({ volume: 0, secondary: {
    assetId: "second", kind: "video", fit: "cover", focusX: 50, focusY: 50, scale: 1, trim: 0, volume: 0.4,
  } })])), true);
  assert.equal(planHasAudio(plan(materialsV2Template, [scene({ volume: 0.5 })])), false);
  assert.equal(planHasAudio(plan("materials-composition", [scene({ volume: 0.5 })])), false);
  assert.equal(planHasAudio(plan("clay-story", [scene({ volume: 0.5 })])), false);
  assert.equal(planHasAudio(plan(universalTemplate, [scene({ volume: 0.5 })])), false);
});

test("hasAudio учитывает музыку, озвучку и эффекты во всех шаблонах", () => {
  for (const templateId of [
    editorialTemplate, editorialV2Template, interiorTemplate, materialsV2Template,
    "materials-composition", "clay-story", universalTemplate,
  ] as const) {
    assert.equal(planHasAudio(plan(templateId, [], [track()])), true, templateId);
    assert.equal(planHasAudio(plan(templateId, [])), false, templateId);
  }
  assert.deepEqual(planAudioSummary(plan(editorialTemplate, [scene({ volume: 0.5 })], [track()])), {
    audioTracks: 1, videoAudioTracks: 1, hasAudio: true,
  });
});

test("AAC не блокируется отсутствием WebCodecs AudioEncoder, если canRender подтвердил кодек", () => {
  const diagnostics = diagnoseExport({
    plan: plan(editorialTemplate, [], [track()]), hasAudio: true,
    environment: { ...environment, audioEncoder: false }, check: check(), bitrate,
  });
  assert.equal(diagnostics.ok, true);
  assert.equal(diagnostics.checks.find((entry) => entry.id === "aac")?.status, "ok");
  assert.match(diagnostics.technical, /WebCodecs AudioEncoder: false/);
});

test("без аудиодорожек AAC пропускается и не блокирует экспорт", () => {
  const diagnostics = diagnoseExport({
    plan: plan(editorialTemplate, [], []), hasAudio: false, environment, check: check({ resolvedAudioCodec: null }), bitrate,
  });
  assert.equal(diagnostics.ok, true);
  assert.equal(diagnostics.checks.find((entry) => entry.id === "aac")?.status, "skipped");
  assert.match(diagnostics.checks.find((entry) => entry.id === "aac")?.detail ?? "", /AAC не требуется/);
  assert.match(diagnostics.technical, /Muted: true/);
});

test("ошибка H.264 называет конкретную причину и сохраняет технические детали", () => {
  const diagnostics = diagnoseExport({
    plan: plan(editorialTemplate), hasAudio: false, environment,
    check: check({
      canRender: false,
      issues: [{ type: "video-codec-unsupported", message: "Video codec \"h264\" cannot be encoded by this browser", severity: "error" }],
    }),
    bitrate,
  });
  assert.equal(diagnostics.ok, false);
  assert.equal(diagnostics.checks.find((entry) => entry.id === "h264")?.status, "error");
  assert.match(diagnostics.summary, /H\.264|cannot be encoded/);
  assert.match(diagnostics.technical, /video-codec-unsupported/);
  assert.match(diagnostics.technical, /1080x1920/);
});

test("ошибка AAC не отключает звук автоматически", () => {
  const diagnostics = diagnoseExport({
    plan: plan(editorialTemplate, [], [track()]), hasAudio: true, environment,
    check: check({
      canRender: false,
      issues: [{ type: "audio-codec-unsupported", message: "AAC cannot be encoded", severity: "error" }],
    }),
    bitrate,
  });
  assert.equal(diagnostics.ok, false);
  const aac = diagnostics.checks.find((entry) => entry.id === "aac");
  assert.equal(aac?.status, "error");
  assert.match(aac?.detail ?? "", /не будет отключён автоматически/);
  assert.match(diagnostics.summary, /AAC/);
  assert.match(diagnostics.technical, /Has audio: true/);
});

test("WebCodecs и secure context проверяются отдельно", () => {
  const missing = diagnoseExport({
    plan: plan(editorialTemplate), hasAudio: false,
    environment: { ...environment, videoEncoder: false, audioEncoder: false, secureContext: false },
    check: check({
      canRender: false,
      issues: [{ type: "webcodecs-unavailable", message: "WebCodecs API is not available", severity: "error" }],
    }),
    bitrate,
  });
  assert.equal(missing.ok, false);
  assert.equal(missing.checks.find((entry) => entry.id === "webcodecs")?.status, "error");
  assert.equal(missing.checks.find((entry) => entry.id === "h264")?.status, "skipped");
  assert.equal(missing.checks.find((entry) => entry.id === "secure-context")?.status, "warning");
  assert.match(missing.summary, /WebCodecs/);

  const insecure = diagnoseExport({
    plan: plan(editorialTemplate), hasAudio: false,
    environment: { ...environment, secureContext: false }, check: check(), bitrate,
  });
  assert.equal(insecure.ok, true);
  assert.equal(insecure.checks.find((entry) => entry.id === "secure-context")?.status, "warning");
});

test("разрешение, FPS, bitrate и sample rate проверяются отдельными пунктами", () => {
  const invalid = diagnoseExport({
    plan: { ...plan(editorialTemplate), width: 1081, height: 1920, fps: 0 },
    hasAudio: false, environment, check: check(), bitrate: { videoBitrate: 0, audioBitrate: 0, sampleRate: 0 },
  });
  assert.equal(invalid.ok, false);
  for (const id of ["dimensions", "fps", "bitrate", "sample-rate"]) {
    assert.equal(invalid.checks.find((entry) => entry.id === id)?.status, "error", id);
  }
  assert.match(invalid.technical, /Dimensions: 1081x1920/);
  assert.match(invalid.technical, /FPS: 0/);
  assert.match(invalid.technical, /Sample rate: 0/);
});

test("WebGL, контейнер, output target и render error отражаются в отчёте", () => {
  const diagnostics = diagnoseExport({
    plan: plan(editorialTemplate), hasAudio: false, environment, check: check({
      canRender: false,
      issues: [
        { type: "webgl-unsupported", message: "WebGL is not available", severity: "error" },
        { type: "container-codec-mismatch", message: "MP4 mismatch", severity: "error" },
        { type: "output-target-unsupported", message: "Output target unsupported", severity: "error" },
      ],
    }),
    bitrate, error: new Error("render failed"),
  });
  assert.equal(diagnostics.ok, false);
  for (const id of ["webgl", "container", "output-target", "render"]) {
    assert.equal(diagnostics.checks.find((entry) => entry.id === id)?.status, "error", id);
  }
  assert.match(diagnostics.summary, /render failed/);
  assert.match(diagnostics.technical, /Render error: render failed/);
});

test("ExportDiagnosticError сохраняет структурированные диагностические данные", () => {
  const diagnostics = diagnoseExport({
    plan: plan(editorialTemplate), hasAudio: false, environment, check: check(), bitrate,
  });
  const error = new ExportDiagnosticError(diagnostics);
  assert.equal(error.name, "ExportDiagnosticError");
  assert.equal(error.message, diagnostics.summary);
  assert.equal(error.diagnostics, diagnostics);
});
